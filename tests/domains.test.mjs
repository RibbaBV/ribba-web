import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN, HOST, APP_HOSTS, LEGACY_ACCOUNT_HOST, redirectHostVoor } from '../lib/domains.ts';

// Stap 3 van de overstap naar ribba.nl (P73): nieuwe links op mijn.ribba.nl,
// mijn.ribba.app blijft volledig werken zonder door te sturen.

test('accountdomein is mijn.ribba.nl', () => {
  assert.equal(HOST.account, 'mijn.ribba.nl');
  assert.equal(DOMAIN.account, 'https://mijn.ribba.nl');
});

test('mijn.ribba.app hoort nog bij de app (posthog, linker)', () => {
  assert.equal(LEGACY_ACCOUNT_HOST, 'mijn.ribba.app');
  assert.ok(APP_HOSTS.includes('mijn.ribba.app'));
  assert.ok(APP_HOSTS.includes('mijn.ribba.nl'));
});

test('mijn.ribba.app stuurt accountroutes nog niet door', () => {
  for (const pad of ['/login', '/upgrade', '/reset', '/app', '/app/rijschool/agenda', '/mijn-ribba', '/registreren']) {
    assert.equal(redirectHostVoor('mijn.ribba.app', pad), null, pad);
  }
});

test('mijn.ribba.nl serveert accountroutes zelf', () => {
  assert.equal(redirectHostVoor('mijn.ribba.nl', '/login'), null);
  assert.equal(redirectHostVoor('mijn.ribba.nl', '/app'), null);
});

test('chat- en linkroutes gaan naar hun eigen host, ook vanaf .nl en .app', () => {
  assert.equal(redirectHostVoor('mijn.ribba.nl', '/chat'), 'chat.ribba.app');
  assert.equal(redirectHostVoor('mijn.ribba.app', '/join/abc'), 'link.ribba.app');
});

test('accountroutes op chat/link gaan naar mijn.ribba.nl', () => {
  assert.equal(redirectHostVoor('chat.ribba.app', '/login'), 'mijn.ribba.nl');
  assert.equal(redirectHostVoor('link.ribba.app', '/upgrade'), 'mijn.ribba.nl');
});

test('API, root en onbekende hosts nooit doorsturen', () => {
  assert.equal(redirectHostVoor('mijn.ribba.app', '/api/stripe-webhook'), null);
  assert.equal(redirectHostVoor('mijn.ribba.app', '/'), null);
  assert.equal(redirectHostVoor('localhost', '/login'), null);
  assert.equal(redirectHostVoor('ribba-pro.vercel.app', '/login'), null);
});
