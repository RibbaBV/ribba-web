// Het menu van het supportportaal (herindeling 7 december 2026).
//
// Eén plek die zegt welke hoofdingangen er zijn en welke pagina's daaronder
// vallen. Alleen weergave: wie iets mag zien bepaalt uitsluitend de API.
//
// De indeling volgt de vragen van de dag: wat is er nieuw (Vandaag), hoe gaat
// het met leerlingen, hoe gaat het met rijscholen, wie heeft hulp nodig.

export type SupportNavKey = 'vandaag' | 'leerlingen' | 'rijscholen' | 'hulpvragen' | 'tegoed' | 'meer' | 'techniek' | 'instellingen';
export interface SupportNavLink { href: string; label: string }
export interface SupportNavItem extends SupportNavLink { key: SupportNavKey; sections: SupportNavLink[] }

export const SUPPORT_HOME = '/support/dashboard/vandaag';

export const supportNav: SupportNavItem[] = [
  { key: 'vandaag', href: SUPPORT_HOME, label: 'Dashboard', sections: [] },
  { key: 'leerlingen', href: '/support/dashboard/gebruikers', label: 'Leerlingen', sections: [
    { href: '/support/dashboard/gebruikers', label: 'Groei en activiteit' },
    { href: '/support/dashboard/learners', label: 'Zoeken en hulp' },
  ] },
  { key: 'rijscholen', href: '/support/dashboard', label: 'Rijscholen', sections: [
    { href: '/support/dashboard', label: 'Overzicht en aandacht' },
    { href: '/support/dashboard/inschrijvingen', label: 'Nieuwe aanmeldingen' },
    { href: '/support', label: 'Zoeken en aanpassen' },
  ] },
  { key: 'hulpvragen', href: '/support/dashboard/journey', label: 'Hulpvragen', sections: [] },
  { key: 'tegoed', href: '/support/dashboard/tegoed', label: 'Tegoed', sections: [] },
  { key: 'meer', href: '/support/gebruik', label: 'Appgebruik', sections: [] },
  { key: 'techniek', href: '/support/dashboard/techniek', label: 'Techniek', sections: [] },
  { key: 'instellingen', href: '/support/instellingen', label: 'Instellingen', sections: [] },
];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

/** Bij welke hoofdingang hoort dit pad? Onbekende supportpaden vallen onder Rijscholen (dossier, bewerken). */
export function supportNavKey(path: string): SupportNavKey {
  if (under(path, '/support/dashboard/vandaag')) return 'vandaag';
  if (under(path, '/support/dashboard/gebruikers') || under(path, '/support/dashboard/learners')) return 'leerlingen';
  if (under(path, '/support/dashboard/journey')) return 'hulpvragen';
  if (under(path, '/support/dashboard/tegoed')) return 'tegoed';
  if (under(path, '/support/gebruik')) return 'meer';
  if (under(path, '/support/dashboard/techniek')) return 'techniek';
  if (under(path, '/support/instellingen')) return 'instellingen';
  return 'rijscholen';
}

/** Welke subpagina is actief? Het dossier van een school (/support/<id>) hoort bij 'Zoeken en aanpassen'. */
export function supportSectionHref(path: string): string | null {
  const item = supportNav.find(entry => entry.key === supportNavKey(path))!;
  if (!item.sections.length) return null;
  const exact = item.sections.find(section => section.href === path);
  if (exact) return exact.href;
  const nested = item.sections
    .filter(section => section.href !== '/support' && section.href !== '/support/dashboard' && under(path, section.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (nested) return nested.href;
  return item.key === 'rijscholen' && !under(path, '/support/dashboard') ? '/support' : null;
}
