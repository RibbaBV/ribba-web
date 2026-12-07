// Rekenwerk voor de startpagina "Vandaag" en de kerncijfers op Leerlingen.
//
// Uitsluitend optellen van cijfers die de bestaande bronnen al leveren
// (owner_support_usage, owner_signup_weeks, conversierapport). Geen nieuwe
// meting en geen eigen definitie: wat "met rijschool" betekent, bepaalt de bron.
import type { UsageDay } from './support-usage';
import type { Signup } from './owner-signups';
import type { Metric } from './conversion-metrics';

export interface NewLearners { withSchool: number; withoutSchool: number; unknown: number; total: number }

const count = (day: UsageDay): NewLearners => ({
  withSchool: day.new_with_school, withoutSchool: day.new_without_school, unknown: day.new_unknown,
  total: day.new_with_school + day.new_without_school + day.new_unknown,
});
const add = (a: NewLearners, b: NewLearners): NewLearners => ({
  withSchool: a.withSchool + b.withSchool, withoutSchool: a.withoutSchool + b.withoutSchool,
  unknown: a.unknown + b.unknown, total: a.total + b.total,
});
const none: NewLearners = { withSchool: 0, withoutSchool: 0, unknown: 0, total: 0 };

/**
 * Nieuwe leerlingen: vandaag en opgeteld over de aangeleverde dagen.
 * De nieuwste dag is vandaag; `limit` begrenst de periode tot de nieuwste dagen.
 * Zonder dagen is er geen meting en geven we null terug, nooit nul.
 */
export function newLearners(days: UsageDay[], limit = Infinity): { latestDay: string; today: NewLearners; period: NewLearners; days: number } | null {
  if (!days.length) return null;
  const sorted = [...days].sort((a, b) => b.day.localeCompare(a.day)).slice(0, limit);
  return { latestDay: sorted[0].day, today: count(sorted[0]), period: sorted.map(count).reduce(add, none), days: sorted.length };
}

/** Per dag, nieuwste eerst, voor de tabel op Vandaag. */
export function newLearnerRows(days: UsageDay[], limit = 7): ({ day: string } & NewLearners)[] {
  return [...days].sort((a, b) => b.day.localeCompare(a.day)).slice(0, limit).map(day => ({ day: day.day, ...count(day) }));
}

/** Alle inschrijvingen, nieuwste eerst; ongeldige datums achteraan. De volgorde van de bron is geen contract. */
export function newestSignups(signups: Signup[]): Signup[] {
  const at = (signup: Signup) => { const time = Date.parse(signup.created_at); return Number.isFinite(time) ? time : -Infinity; };
  return [...signups].sort((a, b) => at(b) - at(a));
}

/** Website-inschrijvingen van rijscholen in de laatste `days` dagen vóór het meetmoment, nieuwste eerst. */
export function recentSignups(signups: Signup[], capturedAt: string, days = 7): Signup[] {
  const end = Date.parse(capturedAt);
  if (!Number.isFinite(end)) return [];
  const start = end - days * 86_400_000;
  return signups
    .filter(signup => { const at = Date.parse(signup.created_at); return Number.isFinite(at) && at > start && at <= end; })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Kon de bron van de terugkeercijfers worden gelezen? Zo niet, dan is een leeg cijfer een storing en geen gebrek aan historie. */
export function returnSourceReady(states: Record<string, { status: string }> | undefined): boolean {
  // Zonder leesbare scholenlijst gooit het rapport alle events weg; dat is evengoed een storing.
  return states?.events?.status === 'ready' && states?.schools?.status === 'ready';
}

export interface ReturnRate { percent: number; returned: number; active: number; fullDays: number }

/**
 * Terugkeer uit het conversierapport: van de leerlingen die op een dag actief
 * waren, hoeveel waren er later opnieuw actief. Alleen volledig gemeten dagen;
 * zonder zulke dagen is het antwoord onbekend (null), geen 0%.
 */
export function returnRate(metric: Metric | undefined): ReturnRate | null {
  if (!metric || metric.current === null || metric.denominator <= 0) return null;
  return { percent: metric.current, returned: metric.numerator, active: metric.denominator, fullDays: metric.sampleDays };
}
