// Eén dag als periodekeuze op de supportpagina's (12 dec 2026).
import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseUsageDays,usageRpcDays,trimUsageDays} from '../lib/support-usage.ts';
import {parsePeriode,periodes} from '../lib/app-gebruik.ts';
import {dagenLabel} from '../lib/support-period.ts';
import {buildConversionReport} from '../lib/conversion-metrics.ts';
import {supportPosthogQuery} from '../lib/support-posthog.ts';

const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const day=(d,n)=>({day:d,measured:true,new_with_school:n,new_without_school:n+1,new_unknown:0,new_school_users:0,active_with_school:0,active_without_school:0,active_school_users:0,active_parents:0});

test('één dag is een geldige keuze en heet "1 dag"',()=>{
 assert.equal(parseUsageDays('1'),1);
 assert.equal(parseUsageDays('2'),null,'andere waarden blijven geweigerd');
 assert.equal(parsePeriode('1'),1);
 assert.deepEqual([...periodes],[1,7,30,90]);
 assert.equal(dagenLabel(1),'1 dag');
 assert.equal(dagenLabel(7),'7 dagen');
});

test('één dag leest de meting van 7 dagen en houdt alleen vandaag over',()=>{
 assert.equal(usageRpcDays(1),7,'de databasefunctie kent alleen 7, 30 en 90');
 for(const d of [7,30,90])assert.equal(usageRpcDays(d),d);
 const data={captured_at:'x',totals:{learners:12},days:[day('2026-12-10',1),day('2026-12-12',5),day('2026-12-11',3)]};
 const one=trimUsageDays(data,1);
 assert.deepEqual(one.days.map(d=>d.day),['2026-12-12'],'de nieuwste dag, ook als de volgorde afwijkt');
 assert.deepEqual(one.totals,{learners:12},'totalen blijven staan');
 assert.equal(data.days.length,3,'het origineel verandert niet');
 assert.equal(trimUsageDays(data,7),data,'andere periodes blijven ongemoeid');
 assert.deepEqual(trimUsageDays({status:'x'},1),{status:'x'},'zonder dagrijen verzinnen we niets');
});

test('conversierapport over één dag: alleen vandaag, voorlopig en zonder verzonnen percentage',()=>{
 const ready={status:'ready'};
 const s={capturedAt:'2026-11-12T18:00:00Z',accounts:[],schools:[],links:[],receipts:[],referrals:[],states:{events:ready,accounts:ready,schools:ready,links:ready,receipts:ready,referrals:ready},
  events:[['old','StudentDashboard','2026-11-09T12:00:00Z'],['a','Theorie','2026-11-12T09:00:00Z'],['a','TheorieHoofdstuk','2026-11-12T09:05:00Z'],['b','Theorie','2026-11-12T10:00:00Z']]
   .map(([user_id,scherm,ontvangen_op],i)=>({id:i+1,user_id,scherm,ontvangen_op,rol:'leerling',school_id:null,soort:'scherm',element:null,ota_id:'release',sessie_id:'s'}))};
 const r=buildConversionReport(s,1,'leerlingen'),m=r.metrics.find(x=>x.id==='activation');
 assert.equal(r.days,1);
 assert.deepEqual(m.daily.map(p=>p.day),['2026-11-12'],'de periode is alleen vandaag');
 const today=m.daily.at(-1);
 assert.equal(today.provisional,true);assert.equal(today.numerator,1);assert.equal(today.denominator,2);
 assert.equal(m.current,null,'een lopende dag is geen volledig cohort');
 assert.equal(r.northStar.active,2,'actieve gebruikers van vandaag');
});

test('PostHog over één dag vraagt de laatste 24 uur',()=>{
 assert.match(supportPosthogQuery(1),/INTERVAL 1 DAY/);
});

import {resolvePeriod, validRange} from '../lib/support-period.ts';
test('gelijke kalenderdagen bij wintertijd, zomertijd en jaarwisseling',()=>{
 assert.equal(resolvePeriod('Gisteren','2027-01-01').from,'2026-12-31');
 assert.equal(resolvePeriod('7 dagen','2026-03-30').from,'2026-03-23');
 assert.equal(resolvePeriod('30 dagen','2026-10-26').to,'2026-10-25');
 assert.equal(resolvePeriod('90 dagen','2026-12-13').days,90);
 assert.equal(validRange('2026-02-30','2026-03-01','2026-03-01'),false);
 assert.equal(validRange('2026-12-13','2026-12-14','2026-12-13'),false);
 assert.equal(validRange('2026-09-14','2026-12-13','2026-12-13'),false);
 for(const file of ['dashboard/gebruikers/overview','dashboard/vandaag/today-view','gebruik/page','dashboard/inschrijvingen/page']){
  assert.match(read('app/(support)/support/'+file+'.tsx'),/<PeriodBar/);
 }
 assert.doesNotMatch(read('app/(support)/support/dashboard/gebruikers/return-panel.tsx'),/days===1\?7/);
});

process.env.NEXT_PUBLIC_SUPABASE_URL='https://fixture.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='fixture';
let calls;
const usage={captured_at:'2026-12-12T10:00:00Z',totals:{learners:3},days:[day('2026-12-12',2),day('2026-12-11',1),day('2026-12-10',0)]};
const client={auth:{getUser:async()=>({data:{user:{id:'verified-owner'}},error:null})},from:()=>({insert:async()=>({error:null})}),
 rpc:async(name,args)=>{calls.push({name,args});return name==='owner_support_usage'?{data:usage,error:null}:{data:true,error:null};}};
mock.module('@supabase/supabase-js',{namedExports:{createClient:()=>client}});
mock.module('next/server',{namedExports:{NextRequest:class{},NextResponse:{json:(body,init)=>({body,status:init?.status??200,headers:new Headers(init?.headers)})}}});
const {GET}=await import('../app/api/support/gebruikers/route.ts');
const jwt=`h.${Buffer.from(JSON.stringify({aal:'aal2',amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)}]})).toString('base64url')}.s`;
const req=url=>({url,headers:new Headers({authorization:`Bearer ${jwt}`}),json:async()=>null});

test('de route geeft bij ?days=1 alleen de dagrij van vandaag terug',async()=>{
 calls=[];const r=await GET(req('https://ribba.test/api/support/gebruikers?days=1'));
 assert.equal(r.status,200);
 assert.deepEqual(calls.filter(c=>c.name==='owner_support_usage'),[{name:'owner_support_usage',args:{p_actor:'verified-owner',p_days:7}}]);
 assert.deepEqual(r.body.days.map(d=>d.day),['2026-12-12']);
 assert.deepEqual(r.body.totals,{learners:3});
 calls=[];const week=await GET(req('https://ribba.test/api/support/gebruikers?days=7'));
 assert.equal(week.body.days.length,3,'7 dagen blijft de volledige reeks');
});

test('databaseaggregaten blijven bruikbaar boven 50.000 en nemen geen vandaag mee in gisteren',()=>{
 const ready={status:'ready'};
 const sources={capturedAt:'2026-12-13T02:00:00Z',events:[],schools:[],accounts:[],links:[],receipts:[],referrals:[],
   states:{events:ready,accounts:ready,links:ready,schools:ready,receipts:ready,referrals:ready},
   activity:{historyStart:'2026-11-01T12:00:00Z',events:101427,active:595,engaged:150,registrations:{'2026-12-12':29},
     daily:{'2026-12-12':{activation:[5,10],retention7:[0,595]},'2026-12-13':{activation:[8,8]}}}};
 const report=buildConversionReport(sources,1,'leerlingen',false,'2026-12-12');
 assert.equal(report.quality.events,101427);
 assert.equal(report.northStar.active,595);
 assert.equal(report.metrics.find(m=>m.id==='activation').current,50);
 assert.equal(report.metrics.find(m=>m.id==='acquisition').current,29);
 assert.equal(report.metrics.find(m=>m.id==='retention7').current,null);
});

test('dashboard ontvangt alleen de actuele aantallen en onderscheidt nul van uitval',async t=>{
 const {GET:journey}=await import('../app/api/support/dashboard/journey/route.ts');
 let summary={open:0,due:0};
 t.mock.method(client,'rpc',async name=>name==='owner_school_journey'
   ?{data:{support_summary:summary,cases:[{id:'private'}]}}:{data:true});
 const load=()=>journey(req('https://ribba.test/api/support/dashboard/journey?summary=1'));
 assert.deepEqual((await load()).body,{open:0,due:0});
 summary={open:3,due:2,minutes_30d:60};
 assert.deepEqual((await load()).body,{open:3,due:2});
 summary=null;
 assert.equal((await load()).status,503);
});
