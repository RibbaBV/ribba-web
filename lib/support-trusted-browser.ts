import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';

export function trustedBrowserCookie(userId: string): string {
  return `__Host-ribba-support-${userId}`;
}

export function newTrustedBrowserToken(): string {
  return randomBytes(32).toString('base64url');
}

export function trustedBrowserHash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function readTrustedBrowserHash(req: NextRequest, userId: string): string | null {
  const value = req.cookies?.get(trustedBrowserCookie(userId))?.value;
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? trustedBrowserHash(value) : null;
}

export async function trustedBrowserExpiry(
  req: NextRequest, supabase: SupabaseClient, userId: string, reportFailure = false,
): Promise<number | null> {
  const hash = readTrustedBrowserHash(req, userId);
  if (!hash) return null;
  const { data, error } = await supabase.from('support_trusted_browsers')
    .select('expires_at').eq('token_hash', hash).eq('user_id', userId)
    .gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error && reportFailure) throw new Error('Browsercontrole tijdelijk niet beschikbaar');
  if (error) return null;
  if (!data) return null;
  const expiry = Date.parse(data.expires_at);
  return expiry > Date.now() ? expiry : null;
}
