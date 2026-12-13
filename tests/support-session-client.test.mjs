import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
let values, index, effect, callback, resolveSession, tick, unsubscribed, tokenState;
mock.module('react', { namedExports: {
  useState(initial) { const key = index++; values[key] = initial; return [initial, (v) => { values[key] = v; }]; },
  useEffect(fn) { effect = fn; },
  useRef(initial) { return { current: initial }; },
  useCallback(fn) { return fn; },
} });
mock.module('@supabase/ssr', { namedExports: { createBrowserClient: () => ({ auth: {
  onAuthStateChange(fn) { callback = fn; return { data: { subscription: { unsubscribe() { unsubscribed = true; } } } }; },
  getSession() { return new Promise((resolve) => { resolveSession = resolve; }); },
} }) } });
const { useSupportToken } = await import('../app/(support)/support/client.ts');
function SupportHarness() {
  values = []; index = 0; unsubscribed = false;
  globalThis.window = Object.assign(new EventTarget(), { setInterval(fn) { tick = fn; return 1; }, clearInterval() {} });
  globalThis.document = new EventTarget();
  tokenState = useSupportToken();
  return effect();
}
function session(age = 0) {
  const claims = { aal: 'aal2', amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - age }] };
  return { access_token: `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s` };
}
test('signout wint van een oudere getSession-response', async () => {
  const cleanup = SupportHarness();
  callback('SIGNED_OUT', null);
  resolveSession({ data: { session: session() }, error: null });
  await Promise.resolve();
  assert.deepEqual(values, [null, 'geen-toegang']);
  cleanup(); assert.equal(unsubscribed, true);
});
test('oud verzoek is direct ongeldig bij refresh, signout en unmount, vóór een nieuwe render', () => {
  const cleanup = SupportHarness();
  const first = session(10);
  const next = session();
  callback('SIGNED_IN', first);
  assert.equal(tokenState.isCurrentToken(first.access_token), true);
  callback('TOKEN_REFRESHED', next);
  assert.equal(tokenState.isCurrentToken(first.access_token), false);
  assert.equal(tokenState.isCurrentToken(next.access_token), true);
  callback('SIGNED_OUT', null);
  assert.equal(tokenState.isCurrentToken(next.access_token), false);
  callback('SIGNED_IN', next);
  cleanup();
  assert.equal(tokenState.isCurrentToken(next.access_token), false);
});
test('refresh vervangt het token; verlopen MFA en signout verbergen data', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status:403 }));
  const cleanup = SupportHarness();
  const fresh = session(); callback('SIGNED_IN', fresh);
  assert.deepEqual(values, [fresh.access_token, 'ok']);
  const expired = session(30 * 24 * 3600); callback('TOKEN_REFRESHED', expired);
  assert.deepEqual(values, [null, 'laden']);
  await new Promise(setImmediate);
  assert.deepEqual(values, [null, 'geen-toegang']);
  callback('MFA_CHALLENGE_VERIFIED', fresh);
  assert.equal(values[1], 'ok');
  callback('SIGNED_OUT', null);
  tick();
  assert.deepEqual(values, [null, 'geen-toegang']);
  cleanup();
});
test('deadline werkt ook zonder auth-event, en unmount negeert late callbacks', () => {
  const cleanup = SupportHarness();
  const time = Date.now();
  callback('SIGNED_IN', session());
  mock.method(Date, 'now', () => time + 30 * 24 * 3600 * 1000);
  tick();
  assert.deepEqual(values, [null, 'geen-toegang']);
  mock.restoreAll();
  cleanup();
  callback('SIGNED_IN', session());
  assert.deepEqual(values, [null, 'geen-toegang']);
});

test('een wachtwoordsessie krijgt pas na servercontrole toegang en verliest die op de browserdeadline', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({ expiresAt: now + 1000 }),
  }));
  const cleanup = SupportHarness();
  const claims = Buffer.from(JSON.stringify({ aal: 'aal1' })).toString('base64url');
  const accessToken = `h.${claims}.s`;
  callback('SIGNED_IN', { access_token: accessToken });
  assert.deepEqual(values, [null, 'laden']);
  await new Promise(setImmediate);
  assert.deepEqual(values, [accessToken, 'ok']);
  t.mock.method(Date, 'now', () => now + 1000);
  tick();
  assert.deepEqual(values, [null, 'geen-toegang']);
  cleanup();
});

test('tijdelijke storing tijdens browsercontrole geeft pas toegang na geslaagde herhaling',async t=>{
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{
    if(++calls===1)throw new Error('offline');
    return {ok:true,json:async()=>({expiresAt:Date.now()+60000})};
  });
  const cleanup=SupportHarness();
  const token='h.'+Buffer.from(JSON.stringify({aal:'aal1'})).toString('base64url')+'.s';
  callback('SIGNED_IN',{access_token:token});
  assert.deepEqual(values,[null,'laden']);
  await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal(calls,2);
  assert.deepEqual(values,[token,'ok']);
  cleanup();
});
