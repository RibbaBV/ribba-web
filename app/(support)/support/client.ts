'use client';

// Gedeelde supabase-client en sessiecontrole voor de supportschermen.
//
// De client wordt lui aangemaakt: tijdens het prerenderen bestaat er geen
// browser en zou createBrowserClient de build laten klappen.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { hasFreshSupportMfa } from '@/lib/support-session';
import type { SupabaseClient, Session } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  client ??= createBrowserClient(supabaseUrl, supabaseAnonKey);
  return client;
}

export type SessieStatus = 'laden' | 'ok' | 'geen-toegang';

export async function rememberedBrowserExpiry(accessToken: string): Promise<number | null> {
  for(let attempt=0;attempt<3;attempt++){
    try {
      const res = await fetch('/api/support/trusted-browser', {
        headers:{Authorization:`Bearer ${accessToken}`},cache:'no-store',signal:AbortSignal.timeout(6000),
      });
      if(res.ok){
        const {expiresAt}=await res.json();
        return typeof expiresAt==='number' && expiresAt>Date.now()?expiresAt:null;
      }
      if(res.status<500)return null;
    } catch {
      // Bij een tijdelijke netwerkfout blijven alle gegevens afgeschermd.
    }
    if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
  }
  return null;
}

// De API controleert het sessietoken en de browsercookie vóór iedere inzage.
export function useSupportToken(): { token: string | null; status: SessieStatus; isCurrentToken: (candidate: string) => boolean } {
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<SessieStatus>('laden');
  const currentToken = useRef<string | null>(null);
  const isCurrentToken = useCallback((candidate: string) => currentToken.current === candidate, []);

  useEffect(() => {
    let afgebroken = false;
    let revision = 0;
    let currentSession: Session | null = null;
    const supabase = getSupabase();
    let checkedToken: string | null = null;
    let rememberedUntil: number | null = null;
    let checking = false;
    const update = (session: Session | null) => {
      if (afgebroken) return;
      currentSession = session;
      const accessToken = session?.access_token ?? null;
      const fresh = accessToken !== null && hasFreshSupportMfa(accessToken);
      if (checkedToken !== accessToken) {
        checkedToken = accessToken;
        rememberedUntil = null;
        checking = false;
        if (accessToken && !fresh) {
          checking = true;
          const requestRevision = revision;
          void rememberedBrowserExpiry(accessToken).then(expiry => {
            if (afgebroken || revision !== requestRevision || checkedToken !== accessToken) return;
            rememberedUntil = expiry;
            checking = false;
            update(currentSession);
          });
        }
      }
      const allowed = fresh || (rememberedUntil !== null && rememberedUntil > Date.now());
      currentToken.current = allowed ? accessToken : null;
      setToken(currentToken.current);
      setStatus(allowed ? 'ok' : checking ? 'laden' : 'geen-toegang');
    };
    // Geen async auth-aanroepen in de callback: die kunnen de auth-lock blokkeren.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (currentSession?.access_token !== session?.access_token || session === null) revision += 1;
      update(session);
    });
    const initialRevision = revision;
    void supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (revision === initialRevision) update(error ? null : session);
    }).catch(() => {
      if (revision === initialRevision) update(null);
    });
    // Ook zonder netwerkverkeer verdwijnt de data wanneer MFA verloopt.
    // De API bewaakt dezelfde deadline onafhankelijk van deze browserklok.
    const recheck = () => update(currentSession);
    const timer = window.setInterval(recheck, 1000);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      afgebroken = true;
      currentToken.current = null;
      subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);

  return { token, status, isCurrentToken };
}
