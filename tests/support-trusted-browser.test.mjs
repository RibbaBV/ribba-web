import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  newTrustedBrowserToken, trustedBrowserCookie, trustedBrowserExpiry, trustedBrowserHash,
} from '../lib/support-trusted-browser.ts';

const user = 'staff-a';
const value = newTrustedBrowserToken();
const expiry = Date.now() + 60_000;

function request(cookieOwner = user, cookieValue = value) {
  return new NextRequest('https://mijn.ribba.app/api/support/trusted-browser', {
    headers: { cookie: `${trustedBrowserCookie(cookieOwner)}=${cookieValue}` },
  });
}

function database(row, error = null) {
  const filters = {};
  const query = {
    select(column) { assert.equal(column, 'expires_at'); return this; },
    eq(column, value) { filters[column] = value; return this; },
    gt(column, value) { filters[column] = value; return this; },
    async maybeSingle() {
      const match = row && row.user_id === filters.user_id && row.token_hash === filters.token_hash
        && row.expires_at > filters.expires_at;
      return { data: match ? row : null, error };
    },
  };
  return { from(table) { assert.equal(table, 'support_trusted_browsers'); return query; } };
}

test('een geregistreerde browser wordt alleen voor hetzelfde account geaccepteerd', async () => {
  const db = database({ user_id: user, token_hash: trustedBrowserHash(value), expires_at: new Date(expiry).toISOString() });
  assert.equal(await trustedBrowserExpiry(request(), db, user), expiry);
  assert.equal(await trustedBrowserExpiry(request(), db, 'staff-b'), null);
  assert.equal(await trustedBrowserExpiry(request('staff-b'), db, 'staff-b'), null);
  assert.equal(await trustedBrowserExpiry(request(user, newTrustedBrowserToken()), db, user), null);
});

test('verlopen, ingetrokken en onleesbare registraties verlenen geen toegang', async () => {
  const expired = { user_id: user, token_hash: trustedBrowserHash(value), expires_at: new Date(0).toISOString() };
  assert.equal(await trustedBrowserExpiry(request(), database(expired), user), null);
  assert.equal(await trustedBrowserExpiry(request(), database(null), user), null);
  assert.equal(await trustedBrowserExpiry(request(), database(null, new Error('offline')), user), null);
});

test('registratie na TOTP overleeft een nieuwe wachtwoordsessie en kan worden ingetrokken', async t => {
  const rows = new Map();
  let activeUser = user;
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: activeUser } }, error: null }) },
    rpc: async () => ({ data: true, error: null }),
    from(table) {
      assert.equal(table, 'support_trusted_browsers');
      const filters = [];
      const query = {
        eq(column, value) { filters.push(row => row[column] === value); return this; },
        lte(column, value) { filters.push(row => row[column] <= value); return this; },
        gt(column, value) { filters.push(row => row[column] > value); return this; },
        select() { return this; },
        delete() { return this; },
        insert(row) { rows.set(row.token_hash, row); return { error: null }; },
        maybeSingle() { return { data: [...rows.values()].find(row => filters.every(match => match(row))) }; },
        then(resolve) {
          for (const [hash, row] of rows) {
            if (filters.every(match => match(row))) rows.delete(hash);
          }
          resolve({ error: null });
        },
      };
      return query;
    },
  };
  mock.module('../lib/support-auth.ts', { namedExports: { getServiceClient: () => supabase } });
  const { POST, GET, DELETE } = await import('../app/api/support/trusted-browser/route.ts');
  const verifiedAt = Math.floor(Date.now() / 1000);
  t.mock.method(Date,'now',()=>verifiedAt*1000+500);
  const authorization = (aal, timestamp = verifiedAt) =>
    'Bearer a.' + Buffer.from(JSON.stringify({ aal, amr: [{ method: 'totp', timestamp }] })).toString('base64url') + '.b';
  function send(auth, cookie, scope = '') {
    return new NextRequest('https://mijn.ribba.app/api/support/trusted-browser' + scope, {
      headers: { authorization: auth, ...(cookie ? { cookie } : {}) },
    });
  }

  assert.equal((await POST(send(authorization('aal1')))).status, 403);
  assert.equal((await POST(send(authorization('aal2', verifiedAt - 301)))).status, 403);
  const registered = await POST(send(authorization('aal2')));
  assert.equal(registered.status, 200);
  const setCookie = registered.headers.get('set-cookie');
  assert.match(setCookie, /Path=\//i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  assert.match(setCookie, /Max-Age=2591999/i);
  const cookie = setCookie.split(';')[0];
  const saved = [...rows.values()][0];
  assert.equal(saved.token_hash, trustedBrowserHash(cookie.split('=')[1]));
  const login = authorization('aal1');
  const deadline = (verifiedAt + 30 * 24 * 60 * 60) * 1000;
  assert.deepEqual(await (await GET(send(login, cookie))).json(), { expiresAt: deadline });
  assert.deepEqual(await (await GET(send(login))).json(), { expiresAt: null });
  activeUser = 'staff-b';
  assert.deepEqual(await (await GET(send(login, cookie))).json(), { expiresAt: null });
  activeUser = user;
  assert.equal((await DELETE(send(login, undefined, '?scope=all'))).status, 403);
  assert.equal((await DELETE(send(authorization('aal2'), undefined, '?scope=all'))).status, 200);
  assert.deepEqual(await (await GET(send(login, cookie))).json(), { expiresAt: null });
});
