// De website-app op mijn.ribba.app/app (plan W8 in ribbaPro).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { appWebsiteOrigin, appWebsiteRewrites } from '../lib/app-website.ts';
import { canonicalHostForPath, HOST } from '../lib/domains.ts';

describe('appWebsiteRewrites', () => {
  test('doet niets zolang de origin ontbreekt', () => {
    assert.deepEqual(appWebsiteRewrites(undefined), []);
    assert.deepEqual(appWebsiteRewrites(''), []);
  });

  test('stuurt /app en alles eronder door, met behoud van het pad', () => {
    assert.deepEqual(appWebsiteRewrites('https://ribba-app.vercel.app'), [
      { source: '/app', destination: 'https://ribba-app.vercel.app/app' },
      { source: '/app/:pad*', destination: 'https://ribba-app.vercel.app/app/:pad*' },
    ]);
  });

  test('accepteert een afsluitende slash', () => {
    assert.equal(appWebsiteOrigin('https://ribba-app.vercel.app/'), 'https://ribba-app.vercel.app');
  });

  for (const fout of ['http://ribba-app.vercel.app', 'https://x.vercel.app/app', 'https://x.vercel.app?a=1', 'https://u:p@x.vercel.app', 'geen-url']) {
    test(`weigert ${fout}`, () => {
      assert.equal(appWebsiteOrigin(fout), null);
      assert.deepEqual(appWebsiteRewrites(fout), []);
    });
  }
});

describe('/app hoort bij het accountdomein', () => {
  for (const pad of ['/app', '/app/rijschool/agenda', '/app/student-login']) {
    test(pad, () => assert.equal(canonicalHostForPath(pad), HOST.account));
  }
  test('een slug die met app begint blijft ongeclassificeerd', () => {
    assert.equal(canonicalHostForPath('/appelboom'), null);
  });
});
