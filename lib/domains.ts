// Drie productie-domeinen, één Next-app (zelfde Vercel-project). Elk domein
// heeft één doel; de middleware canonicaliseert paginaroutes naar het juiste
// host en link-generatie gebruikt de juiste base-URL per doel.
//
// - chat.ribba.app  → anonieme web-chat + marketplace-entry (/chat, /i, /r)
// - link.ribba.app  → referral/invite-links (/join, /[slug])
// - mijn.ribba.nl   → "Mijn Ribba": account/planner + de rest (login, upgrade,
//                     registreren, betaling, reset, legal, ...)
//
// mijn.ribba.app was tot 1 dec 2026 het accountdomein (stap 3 van de overstap
// naar ribba.nl, open-werkitems P73). Het blijft draaien, zonder doorsturen:
// wie daar ingelogd is, blijft ingelogd. Nieuwe links wijzen naar mijn.ribba.nl.
// Pas in stap 4 gaat mijn.ribba.app doorsturen (LEGACY_ACCOUNT_REDIRECT).

export const HOST = {
  chat: 'chat.ribba.app',
  referral: 'link.ribba.app',
  account: 'mijn.ribba.nl',
} as const;

// Het oude accountdomein. Werkt nog volledig, maar is niet meer canoniek.
export const LEGACY_ACCOUNT_HOST = 'mijn.ribba.app';

// Stap 4 (eigen GO): op true zetten, dan stuurt mijn.ribba.app paginaroutes
// met een 308 door naar mijn.ribba.nl. API-routes blijven altijd werken.
export const LEGACY_ACCOUNT_REDIRECT = false;

export const DOMAIN = {
  chat: `https://${HOST.chat}`,
  referral: `https://${HOST.referral}`,
  account: `https://${HOST.account}`,
} as const;

// Alle domeinen waarop de app zelf draait (voor de cross-domain linker en de
// middleware-hostcheck). Apex ribba.app is de vergelijkingssite (andere repo).
export const APP_HOSTS: readonly string[] = [HOST.chat, HOST.referral, HOST.account, LEGACY_ACCOUNT_HOST];

// Chat/marketplace-entry routes → chat.ribba.app
const CHAT_PREFIXES = ['/chat', '/i', '/r'];
// Referral/invite-links + partner- en ambassadeursportal → link.ribba.app  (/[slug] blijft
// bewust ongeclassificeerd: een catch-all is in de middleware niet te
// onderscheiden van een typefout, dus die dwingen we niet af — invite-links
// worden al mét link.ribba.app gegenereerd.)
const REFERRAL_PREFIXES = ['/join', '/partner', '/ambassadeur'];
// Account/planner + de rest → mijn.ribba.nl
const ACCOUNT_PREFIXES = [
  '/login', '/upgrade', '/registreren', '/mijn-ribba', '/payment', '/reset',
  '/set-password', '/welkom', '/pro', '/rijschool-planner', '/verwerkersovereenkomst',
  '/privacy', '/voorwaarden', '/terms', '/admin', '/cal', '/parent-invite',
  '/support',
  // De website-app (lib/app-website.ts): alleen op het accountdomein, zodat hij
  // dezelfde inlogcookie deelt als de rest van Mijn Ribba.
  '/app',
];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Canonieke host voor een paginaroute, of null als de route niet
// gecanonicaliseerd wordt (API's, _next, .well-known, root, /[slug], onbekend).
export function canonicalHostForPath(pathname: string): string | null {
  if (
    pathname === '/' ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/.well-known')
  ) {
    return null;
  }
  if (matches(pathname, CHAT_PREFIXES)) return HOST.chat;
  if (matches(pathname, REFERRAL_PREFIXES)) return HOST.referral;
  if (matches(pathname, ACCOUNT_PREFIXES)) return HOST.account;
  return null;
}

/**
 * Naar welke host moet de middleware dit verzoek doorsturen? `null` = niet.
 * Puur, zodat het zonder Next getest kan worden (tests/domains.test.mjs).
 */
export function redirectHostVoor(host: string, pathname: string): string | null {
  const canonical = canonicalHostForPath(pathname);
  if (!canonical) return null;
  const isAppHost = APP_HOSTS.includes(host);
  const isMainDomain = host === 'ribba.app' || host === 'www.ribba.app';
  // Het oude accountdomein serveert zijn eigen accountroutes zelf, tot stap 4.
  // Zo blijft een bestaande inlog (cookie per domein) werken.
  const legacyBlijft = !LEGACY_ACCOUNT_REDIRECT && host === LEGACY_ACCOUNT_HOST && canonical === HOST.account;
  // Alleen op een van onze hosts (of het apex-vangnet) en als de host niet al
  // canoniek is. Lokale dev (localhost) laten we met rust.
  if ((isAppHost || isMainDomain) && host !== canonical && !legacyBlijft) return canonical;
  return null;
}
