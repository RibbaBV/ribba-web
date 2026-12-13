import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUPPORT_HOME, supportNav, supportNavKey, supportSectionHref } from '../lib/support-nav.ts';
import { newLearners, newLearnerRows, newestSignups, recentSignups, returnRate, returnSourceReady } from '../lib/support-today.ts';

const day = (d, w, wo, u = 0) => ({ day: d, measured: true, new_with_school: w, new_without_school: wo, new_unknown: u, new_school_users: 9, active_with_school: 9, active_without_school: 9, active_school_users: 9, active_parents: 9 });

test('menu: acht ingangen in vaste volgorde, Vandaag is de startpagina', () => {
  assert.deepEqual(supportNav.map(i => i.label), ['Dashboard', 'Leerlingen', 'Rijscholen', 'Hulpvragen', 'Tegoed', 'Appgebruik', 'Techniek', 'Instellingen']);
  assert.equal(SUPPORT_HOME, '/support/dashboard/vandaag');
  assert.equal(supportNav[0].href, SUPPORT_HOME);
  const hrefs = supportNav.flatMap(i => [i.href, ...i.sections.map(s => s.href)]);
  for (const href of new Set(hrefs)) {
    const file = `app/(support)${href}/page.tsx`;
    assert.doesNotThrow(() => readFileSync(file), `menulink zonder pagina: ${href}`);
  }
});

test('menu: elke bestaande supportpagina valt onder precies de bedoelde ingang', () => {
  const id = '0218195e-e6a9-403d-953d-c9cb5501f834';
  for (const [path, key, section] of [
    ['/support/dashboard/vandaag', 'vandaag', null],
    ['/support/dashboard/gebruikers', 'leerlingen', '/support/dashboard/gebruikers'],
    ['/support/dashboard/learners', 'leerlingen', '/support/dashboard/learners'],
    [`/support/dashboard/learners/${id}`, 'leerlingen', '/support/dashboard/learners'],
    ['/support/dashboard', 'rijscholen', '/support/dashboard'],
    ['/support/dashboard/inschrijvingen', 'rijscholen', '/support/dashboard/inschrijvingen'],
    ['/support', 'rijscholen', '/support'],
    [`/support/${id}`, 'rijscholen', '/support'],
    [`/support/${id}/bewerken`, 'rijscholen', '/support'],
    ['/support/dashboard/journey', 'hulpvragen', null],
    ['/support/dashboard/tegoed', 'tegoed', null],
    ['/support/gebruik', 'meer', null],
    ['/support/instellingen','instellingen',null],
    ['/support/dashboard/techniek', 'techniek', null],
  ]) {
    assert.equal(supportNavKey(path), key, path);
    assert.equal(supportSectionHref(path), section, path);
  }
  // Een pad dat alleen op een ander lijkt, mag niet meeliften.
  assert.equal(supportNavKey('/support/dashboard/gebruikers-oud'), 'rijscholen');
  assert.equal(supportNavKey('/support/gebruikelijk'), 'rijscholen');
});

test('nieuwe leerlingen: vandaag is de nieuwste dag, periode telt alle dagen op', () => {
  const result = newLearners([day('2026-12-05', 1, 2), day('2026-12-07', 3, 4, 1), day('2026-12-06', 0, 5)]);
  assert.deepEqual(result.today, { withSchool: 3, withoutSchool: 4, unknown: 1, total: 8 });
  assert.deepEqual(result.period, { withSchool: 4, withoutSchool: 11, unknown: 1, total: 16 });
  assert.equal(result.days, 3);
  assert.equal(result.latestDay, '2026-12-07');
  assert.equal(newLearners([]), null, 'geen dagen is onbekend, geen nul');
  assert.deepEqual(newLearners([day('2026-12-05', 1, 2), day('2026-12-07', 3, 4, 1), day('2026-12-06', 0, 5)], 2).period, { withSchool: 3, withoutSchool: 9, unknown: 1, total: 13 });
  assert.deepEqual(newLearnerRows([day('2026-12-05', 1, 2), day('2026-12-07', 3, 4, 1), day('2026-12-06', 0, 5)], 2).map(r => [r.day, r.total]), [['2026-12-07', 8], ['2026-12-06', 5]]);
});

test('nieuwe rijscholen: alleen inschrijvingen binnen het venster, nieuwste eerst', () => {
  const at = '2026-12-07T20:00:00Z';
  const s = (created_at, name) => ({ created_at, name, city: null, stage: 'open' });
  const rows = recentSignups([s('2026-11-30T19:59:59Z', 'te oud'), s('2026-12-01T08:00:00Z', 'B'), s('2026-12-07T09:00:00Z', 'A'), s('2026-12-08T09:00:00Z', 'toekomst'), s('kapot', 'ongeldig')], at, 7);
  assert.deepEqual(rows.map(r => r.name), ['A', 'B']);
  assert.deepEqual(recentSignups([s(at, 'x')], 'geen datum'), []);
  const input = [s('2026-12-01T08:00:00Z', 'oud'), s('kapot', 'ongeldig'), s('2026-12-07T09:00:00Z', 'nieuw')];
  assert.deepEqual(newestSignups(input).map(r => r.name), ['nieuw', 'oud', 'ongeldig']);
  assert.equal(input[0].name, 'oud', 'de bronlijst blijft ongewijzigd');
});

test('terugkeer: onbekend blijft onbekend, nooit 0%', () => {
  const metric = { current: 40, numerator: 8, denominator: 20, sampleDays: 5 };
  assert.deepEqual(returnRate(metric), { percent: 40, returned: 8, active: 20, fullDays: 5 });
  assert.equal(returnRate(undefined), null);
  assert.equal(returnRate({ ...metric, current: null }), null);
  assert.equal(returnRate({ ...metric, denominator: 0 }), null);
  const ready = { status: 'ready' };
  assert.equal(returnSourceReady({ events: ready, schools: ready }), true);
  for (const states of [undefined, {}, { events: ready }, { events: { status: 'unavailable' }, schools: ready }, { events: { status: 'truncated' }, schools: ready }, { events: ready, schools: { status: 'unavailable' } }]) assert.equal(returnSourceReady(states), false);
  assert.deepEqual(returnRate({ ...metric, current: 0, numerator: 0 }), { percent: 0, returned: 0, active: 20, fullDays: 5 });
});

test('schermen: startpagina na inloggen, leerlingtab en bestaande links', () => {
  assert.match(readFileSync('app/(support)/support/page.tsx', 'utf8'), /router\.replace\(SUPPORT_HOME\)/);
  const overview = readFileSync('app/(support)/support/dashboard/gebruikers/overview.tsx', 'utf8');
  assert.match(overview, /Nieuw zonder rijschool/);
  assert.match(overview, /Nieuw met rijschool/);
  assert.match(overview, /<ReturnPanel /);
  assert.match(overview, /summary\.days===days\?newLearners/, 'kerncijfers horen bij hun eigen periode');
  assert.match(readFileSync('app/(support)/support/dashboard/gebruikers/return-panel.tsx', 'utf8'), /returnSourceReady\(/);
  // Persoonsgegevens blijven achter een expliciete aanvraag; Vandaag vraagt ze nooit op.
  const today = readFileSync('app/(support)/support/dashboard/vandaag/today-view.tsx', 'utf8');
  assert.doesNotMatch(today, /method:\s*'POST'/);
  assert.match(today, /row\.day===today\?'Vandaag'/);
  assert.match(today, /newestSignups\(signups\.data\.signups\)\.slice/);
  assert.doesNotMatch(today, /api\/support\/dashboard\/learners/);
});

test('Dashboard gebruikt één periodebalk en de actuele hulpvragenbron',()=>{
  const view=readFileSync('app/(support)/support/dashboard/vandaag/today-view.tsx','utf8');
  assert.equal(view.match(/<PeriodBar\/>/g)?.length,1);
  assert.ok(view.includes('/api/support/dashboard/journey?summary=1'));
  assert.ok(!view.includes('schools?.journey'));
});

test('Dashboard en Leerlingen tonen dezelfde actuele leerlingtotalen boven de periodekeuze',()=>{
  const base='app/(support)/support/dashboard/';
  for(const name of ['vandaag/today-view','gebruikers/overview']){
    const view=readFileSync(base+name+'.tsx','utf8');
    assert.match(view,/<LearnerTotals totals=\{[^}]+\.totals\}[^>]*\/>[\s\S]*<PeriodBar\/>/);
    assert.equal(view.match(/<LearnerTotals /g)?.length,1);
  }
  const panel=readFileSync(base+'learner-totals.tsx','utf8');
  for(const group of ["'Totaal leerlingen','learners','all'","'Met actieve rijschool','with_school','with_school'","'Zonder actieve rijschool','without_school','without_school'"])
    assert.ok(panel.includes(group));
  assert.ok(panel.includes("metric:'current'"));
  assert.ok(!panel.includes('usePeriod'));
});
