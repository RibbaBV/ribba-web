// De website-app (React Native Web, repo ribbaPro, plan W8) op mijn.ribba.nl/app (en mijn.ribba.app/app).
//
// De app wordt in ribbaPro gebouwd en staat als eigen Vercel-project online.
// ribba-web stuurt alles onder /app daarheen door (rewrite, geen redirect): voor
// de browser blijft het mijn.ribba.app, dus de inlogcookie van ribba-web en die
// van de website-app zijn dezelfde. Eén keer inloggen voor beide.
//
// Zolang RIBBA_APP_WEBSITE_ORIGIN niet gezet is, doet dit niets: dan bestaat
// /app hier niet en geeft het gewoon een 404, net als nu.
//
// De rewrites staan in `beforeFiles`, zodat de catch-all /[slug] (inschrijflinks)
// /app nooit als rijschool-slug opvat. Er is geen rijschool met slug "app"
// (gemeten 30 nov 2026).

type Rewrite = { source: string; destination: string };

/** Alleen een kale https-origin (geen pad, query of hash), anders null. */
export function appWebsiteOrigin(waarde: string | undefined): string | null {
  if (!waarde) return null;
  let url: URL;
  try {
    url = new URL(waarde.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  return url.origin;
}

export function appWebsiteRewrites(waarde: string | undefined): Rewrite[] {
  const origin = appWebsiteOrigin(waarde);
  if (!origin) return [];
  return [
    { source: '/app', destination: `${origin}/app` },
    { source: '/app/:pad*', destination: `${origin}/app/:pad*` },
  ];
}
