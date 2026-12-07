// Supportportaal — het doorlaatpunt (lib/support-auth.ts).
//
// Dit portaal ontsluit gegevens van álle rijscholen. Wat deze tests vastleggen
// is daarom niet "werkt de happy path", maar de drie eigenschappen waarop de
// hele opzet rust:
//
//   1. GEEN LOGREGEL, GEEN DATA. Faalt het schrijven naar platform_access_log,
//      dan draait de handler niet en komt er niets terug. Dit is de kern: het
//      logboek is de voorwaarde voor toegang, niet een bijproduct ervan. Zonder
//      deze test kan iemand later "even" de logfout opvangen en doorgaan — en
//      dan is de belofte uit de verwerkersovereenkomst (art. 7.3) stil weg.
//   2. FAIL-CLOSED OP ELKE HORDE. Geen token, alleen een wachtwoord (aal1),
//      geen rij in platform_staff: allemaal weigeren, en in de gevallen waar
//      we weten wíé het probeerde óók vastleggen.
//   3. HET SPOOR KLOPT. De logregel bevat de handeling, het niveau en de
//      uitkomst — anders is er wel een logboek maar geen verantwoording.
//
// Niveau 1 en 2 bestaan nog niet als schermen; de redencontrole wordt hier al
// wel bewezen, zodat die er staat vóórdat het eerste leerlinggegeven in beeld
// komt.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

let currentClient;

mock.module('@supabase/supabase-js', { namedExports: { createClient: () => { if (currentClient instanceof Error) throw currentClient; return currentClient; } } });
mock.module('next/server', {
  namedExports: {
    NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200, headers: new Headers(init?.headers) }) },
    NextRequest: class NextRequest {},
  },
});

const { withSupportAccess, readAal } = await import('../lib/support-auth.ts');
const { GET: schoolsGET } = await import('../app/api/support/schools/route.ts');
const { GET: schoolGET } = await import('../app/api/support/schools/[id]/route.ts');

const USER = { id: 'staff-1', email: 'support@ribba.nl' };

/** Token met een aal-claim. De handtekening doet er niet toe: getUser (server-side) valideert. */
function token(aal, extra = {}) {
  const payload = Buffer.from(JSON.stringify({ aal, amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }], ...extra }), 'utf8').toString('base64url');
  return `header.${payload}.signature`;
}

function makeClient({
  user = USER,
  authError = null,
  isStaff = true,
  staffError = null,
  logError = null,
  rpc = {},
} = {}) {
  const logs = [];
  const rpcCalls = [];
  return {
    logs,
    rpcCalls,
    auth: { getUser: async () => ({ data: { user }, error: authError }) },
    rpc: async (naam, args) => {
      rpcCalls.push({ naam, args });
      if (naam === 'is_platform_staff') return { data: isStaff, error: staffError };
      return rpc[naam] ?? { data: null, error: null };
    },
    from(table) {
      assert.equal(table, 'platform_access_log', 'alleen het logboek wordt direct beschreven');
      return {
        insert: async (row) => {
          if (logError) return { error: { message: logError } };
          logs.push(row);
          return { error: null };
        },
      };
    },
  };
}

function req(authorization, url = 'https://mijn.ribba.app/api/support/schools') {
  return {
    url,
    headers: {
      get: (k) => {
        const h = {
          authorization,
          'x-forwarded-for': '203.0.113.9, 10.0.0.1',
          'user-agent': 'test-agent',
        };
        return h[k] ?? null;
      },
    },
  };
}

const NIVEAU_0 = { action: 'schools.list', level: 0 };

// ── 1. Geen logregel, geen data ────────────────────────────────────────

test('logboek onbeschikbaar → geen data, handler draait niet', async () => {
  currentClient = makeClient({ logError: 'connection refused' });
  let handlerDraaide = false;

  const res = await withSupportAccess(req(`Bearer ${token('aal2')}`), NIVEAU_0, async () => {
    handlerDraaide = true;
    return { schools: ['geheim'] };
  });

  assert.equal(handlerDraaide, false,
    'de handler mag niet draaien als de handeling niet vastgelegd kon worden');
  assert.equal(res.status, 503);
  assert.ok(!JSON.stringify(res.body).includes('geheim'), 'er mag geen data lekken');
});

// ── 2. Fail-closed op elke horde ───────────────────────────────────────

test('geen token → 401 en niets in het logboek', async () => {
  currentClient = makeClient();
  let handlerDraaide = false;

  const res = await withSupportAccess(req(null), NIVEAU_0, async () => {
    handlerDraaide = true; return {};
  });

  assert.equal(res.status, 401);
  assert.equal(handlerDraaide, false);
  assert.equal(currentClient.logs.length, 0,
    'zonder geldig token is er geen persoon om de poging aan toe te schrijven');
});

test('ongeldige sessie → 401', async () => {
  currentClient = makeClient({ user: null, authError: { message: 'bad jwt' } });
  const res = await withSupportAccess(req('Bearer rommel'), NIVEAU_0, async () => ({}));
  assert.equal(res.status, 401);
});

test('alleen wachtwoord (aal1) → 403, poging wél vastgelegd', async () => {
  currentClient = makeClient();
  let handlerDraaide = false;

  const res = await withSupportAccess(req(`Bearer ${token('aal1')}`), NIVEAU_0, async () => {
    handlerDraaide = true; return {};
  });

  assert.equal(res.status, 403);
  assert.equal(handlerDraaide, false);
  assert.equal(currentClient.logs.length, 1);
  assert.equal(currentClient.logs[0].result, 'denied');
  assert.equal(currentClient.logs[0].meta.denied_reason, 'mfa_required');
  assert.equal(currentClient.rpcCalls.length, 0,
    'zonder tweede factor hoeven we niet eens te kijken of iemand staff is');
});

test('geen tweefactor-claim in het token → 403 (fail-closed, niet doorlaten)', async () => {
  currentClient = makeClient();
  const res = await withSupportAccess(req('Bearer geen.echte.jwt'), NIVEAU_0, async () => ({}));
  assert.equal(res.status, 403);
  assert.equal(readAal('geen.echte.jwt'), null);
});

test('ingelogd maar geen supportmedewerker → 403 en vastgelegd', async () => {
  currentClient = makeClient({ isStaff: false });
  let handlerDraaide = false;

  const res = await withSupportAccess(req(`Bearer ${token('aal2')}`), NIVEAU_0, async () => {
    handlerDraaide = true; return {};
  });

  assert.equal(res.status, 403);
  assert.equal(handlerDraaide, false);
  assert.equal(currentClient.logs[0].meta.denied_reason, 'not_platform_staff');
});

test('mislukte staff-lookup → weigeren, niet doorlaten', async () => {
  currentClient = makeClient({ isStaff: null, staffError: { message: 'timeout' } });
  const res = await withSupportAccess(req(`Bearer ${token('aal2')}`), NIVEAU_0, async () => ({}));
  assert.equal(res.status, 500);
  assert.equal(currentClient.logs[0].result, 'denied');
});

// ── 3. Het spoor klopt ─────────────────────────────────────────────────

test('bevoegd → data terug, met een volledige logregel', async () => {
  currentClient = makeClient();

  const res = await withSupportAccess(
    req(`Bearer ${token('aal2')}`),
    { action: 'schools.list', level: 0, targetType: 'schools' },
    async ({ user }) => ({ schools: [user.id] }),
  );

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { schools: ['staff-1'] });

  const [log] = currentClient.logs;
  assert.equal(currentClient.logs.length, 1, 'precies één regel per handeling');
  assert.equal(log.staff_user_id, 'staff-1');
  assert.equal(log.staff_email, 'support@ribba.nl');
  assert.equal(log.action, 'schools.list');
  assert.equal(log.level, 0);
  assert.equal(log.result, 'ok');
  assert.equal(log.target_type, 'schools');
  assert.equal(log.ip, '203.0.113.9', 'eerste IP uit x-forwarded-for, niet de hele keten');
  assert.equal(log.user_agent, 'test-agent');
});

test('handler klapt → 500, en de inzage blijft vastgelegd', async () => {
  currentClient = makeClient();

  const res = await withSupportAccess(req(`Bearer ${token('aal2')}`), NIVEAU_0, async () => {
    throw new Error('kapotte query');
  });

  assert.equal(res.status, 500);
  assert.equal(currentClient.logs.length, 2);
  assert.equal(currentClient.logs[0].result, 'ok', 'wie keek staat vast, ook als het daarna misgaat');
  assert.equal(currentClient.logs[1].result, 'error');
});

// ── 4. Redenplicht vanaf niveau 1 ──────────────────────────────────────

test('niveau 1 zonder reden → geweigerd', async () => {
  currentClient = makeClient();
  let handlerDraaide = false;

  const res = await withSupportAccess(
    req(`Bearer ${token('aal2')}`),
    { action: 'student.diagnose', level: 1, targetSchoolId: 'school-1' },
    async () => { handlerDraaide = true; return {}; },
  );

  assert.equal(res.status, 400);
  assert.equal(handlerDraaide, false);
  assert.equal(currentClient.logs[0].meta.denied_reason, 'reason_required');
});

test('niveau 1 mét reden → doorgelaten, reden staat in het logboek', async () => {
  currentClient = makeClient();

  const res = await withSupportAccess(
    req(`Bearer ${token('aal2')}`),
    { action: 'student.diagnose', level: 1, targetSchoolId: 'school-1', reason: 'melding rijschool #12' },
    async () => ({ ok: true }),
  );

  assert.equal(res.status, 200);
  assert.equal(currentClient.logs[0].reason, 'melding rijschool #12');
  assert.equal(currentClient.logs[0].level, 1);
});

// ── 5. De route zelf ───────────────────────────────────────────────────

test('/api/support/schools haalt niveau 0 op via de databasefunctie', async () => {
  currentClient = makeClient({
    rpc: { support_school_overview: { data: [{ school_id: 's1', school_name: 'Liamdrive' }], error: null } },
  });

  const res = await schoolsGET(req(`Bearer ${token('aal2')}`));

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.schools, [{ school_id: 's1', school_name: 'Liamdrive' }]);
  const rpc = currentClient.rpcCalls.find((c) => c.naam === 'support_school_overview');
  assert.ok(rpc, 'de route moet support_school_overview() gebruiken en niet zelf tabellen bevragen');
  assert.equal(currentClient.logs[0].action, 'schools.list');
});

// ── 6. Testscholen staan er standaard uit ──────────────────────────────
//
// Bewust een expliciete kolom (drivingschools.is_internal) en geen naamfilter:
// een filter op '[TEST]' verbergt op een dag een echte klant die toevallig
// "Rijschool Testrit" heet. Wat het scherm toonde, moet bovendien uit het
// logboek te herleiden zijn — vandaar de keuze in meta.

test('scholenlijst laat interne omgevingen standaard weg', async () => {
  currentClient = makeClient({
    rpc: { support_school_overview: { data: [], error: null } },
  });

  await schoolsGET(req(`Bearer ${token('aal2')}`));

  const rpc = currentClient.rpcCalls.find((c) => c.naam === 'support_school_overview');
  assert.deepEqual(rpc.args, { p_include_internal: false },
    'zonder ?intern=1 mogen eigen test- en pilotomgevingen niet meekomen');
  assert.equal(currentClient.logs[0].meta.intern, false);
});

test('?intern=1 toont ze wel, en dat staat in het logboek', async () => {
  currentClient = makeClient({
    rpc: { support_school_overview: { data: [], error: null } },
  });

  await schoolsGET(req(`Bearer ${token('aal2')}`, 'https://mijn.ribba.app/api/support/schools?intern=1'));

  const rpc = currentClient.rpcCalls.find((c) => c.naam === 'support_school_overview');
  assert.deepEqual(rpc.args, { p_include_internal: true });
  assert.equal(currentClient.logs[0].meta.intern, true,
    'achteraf moet te zien zijn wat er op het scherm stond');
});

// ── 7. Schooldetail ────────────────────────────────────────────────────
//
// "Welke klant heb je bekeken" is precies wat een toegangslogboek moet
// vastleggen; zonder target_school_id is de logregel waardeloos.

test('schooldetail legt vast wélke rijschool is bekeken', async () => {
  currentClient = makeClient({
    rpc: {
      support_school_detail: { data: { school: { naam: 'Liamdrive' } }, error: null },
      support_school_events: { data: [{ bron: 'cbr' }], error: null },
    },
  });

  const res = await schoolGET(
    req(`Bearer ${token('aal2')}`, 'https://mijn.ribba.app/api/support/schools/school-9'),
    { params: Promise.resolve({ id: 'school-9' }) },
  );

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.detail, { school: { naam: 'Liamdrive' } });
  assert.deepEqual(res.body.events, [{ bron: 'cbr' }]);

  const [log] = currentClient.logs;
  assert.equal(log.action, 'school.detail');
  assert.equal(log.target_school_id, 'school-9', 'zonder school is de logregel waardeloos');
  assert.equal(log.level, 0);
});

test('schooldetail zonder tweede factor geeft niets prijs', async () => {
  currentClient = makeClient({
    rpc: { support_school_detail: { data: { school: { naam: 'Liamdrive' } }, error: null } },
  });

  const res = await schoolGET(
    req(`Bearer ${token('aal1')}`, 'https://mijn.ribba.app/api/support/schools/school-9'),
    { params: Promise.resolve({ id: 'school-9' }) },
  );

  assert.equal(res.status, 403);
  assert.ok(!JSON.stringify(res.body).includes('Liamdrive'));
  assert.equal(currentClient.rpcCalls.filter((c) => c.naam.startsWith('support_school')).length, 0,
    'er mag niet eens een query naar de school gaan');
});

test('/api/support/schools zonder tweede factor geeft niets prijs', async () => {
  currentClient = makeClient({
    rpc: { support_school_overview: { data: [{ school_name: 'Liamdrive' }], error: null } },
  });

  const res = await schoolsGET(req(`Bearer ${token('aal1')}`));

  assert.equal(res.status, 403);
  assert.ok(!JSON.stringify(res.body).includes('Liamdrive'));
});

for (const fase of ['configuratie', 'authenticatie', 'staff-lookup']) {
  test(`onverwachte fout bij ${fase} → 500, geen toegang en geen cache`, async () => {
    const fout = new Error('gevoelige interne fout');
    currentClient = makeClient();
    if (fase === 'configuratie') currentClient = fout;
    if (fase === 'authenticatie') currentClient.auth.getUser = async () => { throw fout; };
    if (fase === 'staff-lookup') currentClient.rpc = async () => { throw fout; };
    let handlerDraaide = false;
    const res = await withSupportAccess(req(`Bearer ${token('aal2')}`), NIVEAU_0, async () => { handlerDraaide = true; return {}; });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, { error: 'Er ging iets mis.' });
    assert.equal(res.headers.get('Cache-Control'), 'private, no-store, max-age=0');
    assert.equal(res.headers.get('CDN-Cache-Control'), 'no-store');
    assert.equal(res.headers.get('Vercel-CDN-Cache-Control'), 'no-store');
    assert.equal(handlerDraaide, false);
  });
}

for (const [name, amr] of [
  ['ontbrekende MFA-tijd', undefined],
  ['oude MFA ondanks vers token', [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 30 * 24 * 3600 }]],
  ['alleen een verse wachtwoordlogin', [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }]],
]) {
  test(`${name}: API weigert vóór de datahandler en logt de weigering`, async () => {
    currentClient = makeClient();
    let called = false;
    const res = await withSupportAccess(req(`Bearer ${token('aal2', { amr, iat: Math.floor(Date.now() / 1000) })}`), NIVEAU_0,
      async () => { called = true; return { secret: true }; });
    assert.equal(res.status, 403);
    assert.equal(called, false);
    assert.equal(currentClient.logs[0].meta.denied_reason, 'mfa_expired');
    assert.match(res.headers.get('Cache-Control'), /no-store/);
  });
}

// Owner-only dashboard must reject even otherwise-authorized support staff.
const { GET: dashboardGET } = await import('../app/api/support/dashboard/route.ts');
const { POST: insightsPOST } = await import('../app/api/support/dashboard/insights/route.ts');
for (const [name,owner,error,expected] of [
 ['ordinary staff',false,null,403],['unknown owner',null,null,403],
 ['lookup failure',null,{message:'unavailable'},503],['designated owner',true,null,200],
]) {
 test(`owner dashboard: ${name}`,async()=>{
  currentClient=makeClient({rpc:{is_platform_owner:{data:owner,error},owner_growth_dashboard:{data:{status:'collecting'},error:null}}});
  const response=await dashboardGET(req(`Bearer ${token('aal2')}`,'https://mijn.ribba.app/api/support/dashboard?days=7'));
  assert.equal(response.status,expected);
  assert.equal(currentClient.rpcCalls.some(c=>c.naam==='owner_growth_dashboard'),owner===true&&!error);
  assert.match(response.headers.get('Cache-Control'),/no-store/);
 });
}
test('owner-only AI endpoint rejects support staff before provider access',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:false,error:null}}});
 const res=await insightsPOST(req(`Bearer ${token('aal2')}`));
 assert.equal(res.status,403);
 assert.equal(currentClient.rpcCalls.some(c=>c.naam==='owner_growth_dashboard'),false);
});
test('owner dashboard invalid range never reaches data RPC',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null}}});
 const res=await dashboardGET(req(`Bearer ${token('aal2')}`,'https://mijn.ribba.app/api/support/dashboard?days=365'));
 assert.equal(res.status,400);
 assert.equal(currentClient.rpcCalls.some(c=>c.naam==='owner_growth_dashboard'),false);
});
test('owner dashboard blocked when audit unavailable',async()=>{
 currentClient=makeClient({logError:'offline',rpc:{is_platform_owner:{data:true,error:null}}});
 const res=await dashboardGET(req(`Bearer ${token('aal2')}`));
 assert.equal(res.status,503);
 assert.equal(currentClient.rpcCalls.some(c=>c.naam==='owner_growth_dashboard'),false);
});
test('owner AI route stores immutable aggregate evidence with the proposal',async(t)=>{
 const oldKey=process.env.OPENAI_API_KEY,oldModel=process.env.GROWTH_AI_MODEL;
 process.env.OPENAI_API_KEY='test-only';process.env.GROWTH_AI_MODEL='test-model';
 t.after(()=>{if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;if(oldModel===undefined)delete process.env.GROWTH_AI_MODEL;else process.env.GROWTH_AI_MODEL=oldModel;});
 const fixture={status:'ready',days:30,definition_version:1,captured_at:new Date().toISOString(),metrics:{schools:2,new:1,previous_new:0,active:1,previous_active:0,lessons:2,previous_lessons:1},onboarding:{total:1,profile:1,lesson_type:0,first_lesson:0},attention:[{school_id:'private',name:'PRIVATE_SCHOOL_FIXTURE',reason:'no_lesson_type',age_days:7}]};
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_growth_dashboard:{data:fixture,error:null},claim_growth_ai:{data:'run-1',error:null},finish_growth_ai:{data:null,error:null}}});
 t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"suggestions":[]}'}]}]})}));
 const res=await insightsPOST(req(`Bearer ${token('aal2')}`,'https://mijn.ribba.app/api/support/dashboard/insights?days=30'));
 assert.equal(res.status,200);
 const saved=currentClient.rpcCalls.find(c=>c.naam==='finish_growth_ai').args.p_result;
 assert.equal(saved.evidence.metrics.schools,2);
 assert.equal(saved.evidence.signals.no_lesson_type,1);
 assert.ok(!JSON.stringify(saved).includes('PRIVATE_SCHOOL_FIXTURE'));
 assert.ok(!JSON.stringify(saved).includes('private'));
});

const {GET:journeyGET,POST:journeyPOST}=await import('../app/api/support/dashboard/journey/route.ts');
const caseBody={school_id:'00000000-0000-4000-8000-000000000011',id:'00000000-0000-4000-8000-000000000081',revision:0,case:{version:1,topic:'packages',blocker:'how_to',assistance:'together',resolution:'pending',status:'open',minutes:10,follow_up:null}};
for(const handler of [journeyGET,journeyPOST]){
 for(const [name,auth,owner,logError,expected] of [['anonymous',null,true,null,401],['staff',`Bearer ${token('aal2')}`,false,null,403],['expired MFA',`Bearer ${token('aal1')}`,true,null,403],['audit unavailable',`Bearer ${token('aal2')}`,true,'offline',503]]){
  test(`journey ${handler.name} ${name} cannot reach private RPC`,async()=>{
   currentClient=makeClient({logError,rpc:{is_platform_owner:{data:owner,error:null}}});
   const r=await handler({...req(auth,'https://mijn.ribba.app/api/support/dashboard/journey'),text:async()=>JSON.stringify(caseBody)});
   assert.equal(r.status,expected);assert.ok(!currentClient.rpcCalls.some(c=>['owner_school_journey','owner_save_support_case','owner_workflow_summary'].includes(c.naam)));
   assert.match(r.headers.get('Cache-Control'),/no-store/);
  });
 }
}
test('journey write binds actor to verified user and passes only validated fields',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_save_support_case:{data:{status:'saved',revision:1},error:null}}});
 const r=await journeyPOST({...req(`Bearer ${token('aal2')}`),text:async()=>JSON.stringify(caseBody)});
 assert.equal(r.status,200);
 assert.deepEqual(currentClient.rpcCalls.find(c=>c.naam==='owner_save_support_case').args,{p_actor:USER.id,p_school:caseBody.school_id,p_id:caseBody.id,p_revision:0,p_case:caseBody.case});
});
for(const [status,code] of [['conflict',409],['not_found',404]])test(`journey ${status} has actionable status`,async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_save_support_case:{data:{status},error:null}}});
 const r=await journeyPOST({...req(`Bearer ${token('aal2')}`),text:async()=>JSON.stringify(caseBody)});assert.equal(r.status,code);
});
test('journey invalid input is rejected before database write',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null}}});
 const r=await journeyPOST({...req(`Bearer ${token('aal2')}`),text:async()=>JSON.stringify({...caseBody,actor:'forged'})});
 assert.equal(r.status,400);assert.ok(!currentClient.rpcCalls.some(c=>c.naam==='owner_save_support_case'));
});

test('workflow read stays behind owner gate and binds verified actor and school',async()=>{
 const school=caseBody.school_id,workflows={status:'ready',workflows:[],steps:[]};
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_school_journey:{data:{status:'ready',cases:[]},error:null},owner_workflow_summary:{data:workflows,error:null}}});
 const r=await journeyGET(req(`Bearer ${token('aal2')}`,`https://mijn.ribba.app/api/support/dashboard/journey?school=${school}`));
 assert.equal(r.status,200);assert.deepEqual(r.body.workflows,workflows);
 assert.deepEqual(currentClient.rpcCalls.find(c=>c.naam==='owner_workflow_summary').args,{p_actor:USER.id,p_school:school});
 assert.match(r.headers.get('Cache-Control'),/no-store/);
});
test('missing workflow migration preserves support data and explicitly marks unavailable',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_school_journey:{data:{status:'ready',cases:['existing']},error:null},owner_workflow_summary:{data:null,error:{code:'PGRST202'}}}});
 const r=await journeyGET(req(`Bearer ${token('aal2')}`,'https://mijn.ribba.app/api/support/dashboard/journey'));
 assert.equal(r.status,200);const body=r.body;assert.deepEqual(body.cases,['existing']);assert.deepEqual(body.workflows,{status:'unavailable'});
});

const {GET:learnersGET,POST:learnersPOST}=await import('../app/api/support/dashboard/learners/route.ts');
const learnersRequest=(input,authorization=`Bearer ${token('aal2')}`)=>({...req(authorization,'https://mijn.ribba.app/api/support/dashboard/learners'),json:async()=>input});
const learnerInput={filter:'all',query:'private@example.test',page:0,reason:'Registratieproblemen onderzoeken'};
for(const [label,config,status] of [
 ['non-owner',{rpc:{is_platform_owner:{data:false,error:null}}},403],
 ['owner lookup error',{rpc:{is_platform_owner:{data:null,error:{message:'error'}}}},503],
 ['audit failure',{logError:'broken',rpc:{is_platform_owner:{data:true,error:null}}},503],
])test(`learners ${label} cannot read summary or identities`,async()=>{
 for(const route of [learnersGET,learnersPOST]){
  currentClient=makeClient(config);const res=await route(learnersRequest(learnerInput));assert.equal(res.status,status);
  assert.ok(!currentClient.rpcCalls.some(c=>['owner_learner_summary','owner_learner_list_marketing'].includes(c.naam)));
 }
});
test('learner PII is audited at level 2 with the fixed server-side reason; only server identity is sent to DB',async()=>{
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_learner_list_marketing:{data:{rows:[],total:0},error:null}}});
 // Sinds 18 nov 2026 typt de eigenaar geen reden meer; een ongeldige zoekopdracht blijft wel 400.
 let res=await learnersPOST(learnersRequest({...learnerInput,filter:'toString'}));assert.equal(res.status,400);
 assert.ok(!currentClient.rpcCalls.some(c=>c.naam==='owner_learner_list_marketing'));
 res=await learnersPOST(learnersRequest({...learnerInput,p_actor:'forged'}));assert.equal(res.status,200);
 const call=currentClient.rpcCalls.find(c=>c.naam==='owner_learner_list_marketing');assert.equal(call.args.p_actor,USER.id);
 const log=currentClient.logs.find(l=>l.result==='ok');assert.equal(log.level,2);assert.equal(log.reason,'Eigenaar bekijkt het leerlingenoverzicht');
 assert.ok(!JSON.stringify(currentClient.logs).includes('private@example.test'));
 assert.match(res.headers.get('cache-control'),/no-store/);
});
test('learner list falls back to owner_learner_list while the marketing RPC is not deployed',async()=>{
  currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_learner_list_marketing:{data:null,error:{code:'PGRST202',message:'not found'}},owner_learner_list:{data:{rows:[],total:0},error:null}}});
  const res=await learnersPOST(learnersRequest(learnerInput));assert.equal(res.status,200);
  assert.ok(currentClient.rpcCalls.some(c=>c.naam==='owner_learner_list_marketing'));
  const call=currentClient.rpcCalls.find(c=>c.naam==='owner_learner_list');assert.equal(call.args.p_actor,USER.id);
});
test('learner endpoint refuses missing MFA and anonymous requests',async()=>{
 for(const [auth,status] of [[null,401],[`Bearer ${token('aal1')}`,403],[`Bearer ${token('aal2',{amr:[{method:'totp',timestamp:0}]})}`,403]]){
  currentClient=makeClient();const res=await learnersPOST(learnersRequest(learnerInput,auth));assert.equal(res.status,status);
  assert.ok(!currentClient.rpcCalls.some(c=>c.naam==='owner_learner_list_marketing'));
 }
});

const {GET:marketingGET}=await import('../app/api/support/dashboard/marketing/route.ts');
for(const [label,config,status] of [
 ['non-owner',{rpc:{is_platform_owner:{data:false,error:null}}},403],
 ['audit failure',{logError:'unavailable',rpc:{is_platform_owner:{data:true,error:null}}},503],
 ['owner lookup failure',{rpc:{is_platform_owner:{data:null,error:{message:'broken'}}}},503],
])test(`marketing ${label} fails closed`,async()=>{
 currentClient=makeClient(config);
 const response=await marketingGET(req(`Bearer ${token('aal2')}`));
 assert.equal(response.status,status);
 assert.ok(!currentClient.rpcCalls.some(c=>c.naam==='owner_learner_marketing_summary'));
});
test('marketing requires login and fresh MFA, never returns cached data',async()=>{
 for(const auth of [undefined,`Bearer ${token('aal1')}`,`Bearer ${token('aal2',{amr:[{method:'totp',timestamp:1}]})}`]){
  currentClient=makeClient();const response=await marketingGET(req(auth));
  assert.ok([401,403].includes(response.status));
  assert.ok(!currentClient.rpcCalls.some(c=>c.naam==='owner_learner_marketing_summary'));
 }
});
test('marketing summary binds verified owner and sends nothing',async()=>{
 const summary={sending_enabled:false,groups:[]};
 currentClient=makeClient({rpc:{is_platform_owner:{data:true,error:null},owner_learner_marketing_summary:{data:summary,error:null}}});
 const response=await marketingGET(req(`Bearer ${token('aal2')}`));
 assert.equal(response.status,200);assert.deepEqual(response.body,summary);
 assert.match(response.headers.get('cache-control'),/no-store/);
 assert.deepEqual(currentClient.rpcCalls.find(c=>c.naam==='owner_learner_marketing_summary').args,{p_actor:USER.id});
 assert.ok(currentClient.logs.some(l=>l.action==='owner.marketing.summary'));
});
