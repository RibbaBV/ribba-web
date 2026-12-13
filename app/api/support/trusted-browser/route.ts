import type { NextRequest } from 'next/server';
import { getServiceClient } from '@/lib/support-auth';
import { supportJson } from '@/lib/support-response';
import { hasFreshSupportMfa, supportMfaDeadline, SUPPORT_MFA_MAX_AGE_SECONDS } from '@/lib/support-session';
import {
  newTrustedBrowserToken, readTrustedBrowserHash, trustedBrowserCookie,
  trustedBrowserExpiry, trustedBrowserHash,
} from '@/lib/support-trusted-browser';

const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;

async function authenticate(req: NextRequest) {
  const header = req.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  const supabase = getServiceClient();
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return null;
  const { data: staff, error: staffError } = await supabase.rpc('is_platform_staff', { p_user_id: user.id });
  if (staffError || staff !== true) return null;
  return { supabase, user, token };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (!auth) return supportJson({ expiresAt: null }, 403);
  try {
    const expiresAt = await trustedBrowserExpiry(req, auth.supabase, auth.user.id, true);
    return supportJson({ expiresAt });
  } catch {
    return supportJson({ expiresAt: null }, 503);
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticate(req);
  if (!auth) return supportJson({ remembered: false }, 403);
  const now = Date.now();
  const expiry = supportMfaDeadline(auth.token, now);
  const verifiedAt = expiry === null ? 0 : expiry - SUPPORT_MFA_MAX_AGE_SECONDS * 1000;
  // A remembered browser can never register itself or extend its deadline.
  if (!expiry || verifiedAt < now - 5 * 60_000) {
    return supportJson({ remembered: false }, 403);
  }
  const { supabase, user } = auth;
  const oldHash = readTrustedBrowserHash(req, user.id);
  if (oldHash) {
    const { error } = await supabase.from('support_trusted_browsers').delete()
      .eq('user_id', user.id).eq('token_hash', oldHash);
    if (error) return supportJson({ remembered: false }, 503);
  }
  // Remove expired entries for this account as part of normal enrollment.
  const { error: cleanupError } = await supabase.from('support_trusted_browsers').delete()
    .eq('user_id', user.id).lte('expires_at', new Date(now).toISOString());
  if (cleanupError) return supportJson({ remembered: false }, 503);

  const value = newTrustedBrowserToken();
  const { error } = await supabase.from('support_trusted_browsers').insert({
    user_id: user.id, token_hash: trustedBrowserHash(value), expires_at: new Date(expiry).toISOString(),
  });
  if (error) return supportJson({ remembered: false }, 503);
  const res = supportJson({ remembered: true });
  res.cookies.set(trustedBrowserCookie(user.id), value, {
    ...cookieOptions, maxAge: Math.floor((expiry - now) / 1000),
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticate(req);
  if (!auth) return supportJson({ forgotten: false }, 403);
  const { supabase, user } = auth;
  const all = req.nextUrl.searchParams.get('scope') === 'all';
  const hash = readTrustedBrowserHash(req, user.id);
  if (all && !hasFreshSupportMfa(auth.token) && !(await trustedBrowserExpiry(req, supabase, user.id))) {
    return supportJson({ forgotten: false }, 403);
  }
  if (all || hash) {
    const query = supabase.from('support_trusted_browsers').delete().eq('user_id', user.id);
    const { error } = await (all ? query : query.eq('token_hash', hash!));
    if (error) return supportJson({ forgotten: false }, 503);
  }
  const res = supportJson({ forgotten: true });
  res.cookies.set(trustedBrowserCookie(user.id), '', { ...cookieOptions, maxAge: 0 });
  return res;
}
