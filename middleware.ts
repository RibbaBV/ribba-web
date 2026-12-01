import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { redirectHostVoor } from '@/lib/domains';

// Drie domeinen (plus het oude mijn.ribba.app), één app. Elke paginaroute heeft een canonieke host
// (zie lib/domains.ts). Bezoek je een route op het verkeerde domein, dan
// 308-redirecten we naar het juiste. API-routes, _next en .well-known worden
// NIET geredirect (canonicalHostForPath geeft daar null) zodat same-origin
// fetches, webhooks, cron en per-host AASA blijven werken.
//
// De vergelijkingssite draait op apex ribba.app (andere repo). Komt een
// app-route toch op ribba.app binnen, dan sturen we die ook naar zijn
// canonieke host.

function normalizeHost(hostHeader: string): string {
  return hostHeader.split(':')[0].toLowerCase();
}

export function middleware(request: NextRequest) {
  const host = normalizeHost(request.headers.get('host') || '');
  const doel = redirectHostVoor(host, request.nextUrl.pathname);
  if (!doel) return;
  const url = new URL(request.url);
  url.hostname = doel;
  url.port = '';
  url.protocol = 'https:'; // canonieke domeinen zijn https-only
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
