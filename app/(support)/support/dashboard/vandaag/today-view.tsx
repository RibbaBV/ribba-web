'use client';
// De inhoud van "Vandaag": drie bestaande, beveiligde bronnen naast elkaar.
// Elk blok laadt en faalt los van de andere; een storing toont nooit een nul.
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {attentionLabels,type GrowthDashboard} from '@/lib/owner-dashboard';
import {dayLabel,stageLabels,type SignupWeeks} from '@/lib/owner-signups';
import {usageDate,type UsageSummary} from '@/lib/support-usage';
import {newLearnerRows,newLearners,newestSignups,recentSignups} from '@/lib/support-today';
import {amsterdamDay} from '@/lib/conversion-metrics';
import {stageTone} from '../inschrijvingen/dashboard';
import {Banner,Button,Empty,Footer,Grid,Kpi,Kpis,Note,Panel,Pill,Row,Rows,StateMessage,kit} from '../../ui/kit';
import local from './vandaag.module.css';

type Load<T>={data?:T;error?:string};
const day=(value:string)=>new Date(`${value}T12:00:00Z`).toLocaleDateString('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short'});

/** Haalt één bestaande supportbron op binnen de huidige sessie; een nieuwe sessie ziet nooit oude data. */
function useSource<T>(url:string,token:string,isCurrentToken:(token:string)=>boolean,attempt:number):Load<T>|null{
 const key=`${token}|${url}|${attempt}`;
 const [result,setResult]=useState<{key:string}&Load<T>|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(url,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:controller.signal})
   .then(async res=>({res,body:await res.json()}))
   .then(({res,body})=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,...(res.ok?{data:body as T}:{error:body.error??'Laden mislukt.'})});})
   .catch(()=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,error:'Geen verbinding. Probeer opnieuw.'});});
  return()=>controller.abort();
 },[url,token,isCurrentToken,key]);
 return result?.key===key?result:null;
}

export default function Today({token,isCurrentToken}:{token:string;isCurrentToken:(token:string)=>boolean}){
 const [attempt,setAttempt]=useState(0);
 const retry=()=>setAttempt(n=>n+1);
 // Blijft de pagina over middernacht open, dan is de nieuwste rij niet meer 'vandaag': opnieuw ophalen en tot die tijd de datum tonen.
 const [today,setToday]=useState(()=>amsterdamDay(Date.now()));
 const shown=useRef(today);
 useEffect(()=>{
  // Vergelijk met de datum die op het scherm staat, niet met een tweede klokmeting.
  const timer=window.setInterval(()=>{const next=amsterdamDay(Date.now());if(next===shown.current)return;shown.current=next;setToday(next);setAttempt(n=>n+1);},60_000);
  return()=>window.clearInterval(timer);
 },[]);
 const usage=useSource<UsageSummary>('/api/support/gebruikers?days=7',token,isCurrentToken,attempt);
 const growth=useSource<GrowthDashboard|{status:'collecting'}>('/api/support/dashboard?days=7',token,isCurrentToken,attempt);
 const signups=useSource<SignupWeeks>('/api/support/dashboard/signups?weeks=4',token,isCurrentToken,attempt);

 const learners=usage?.data?newLearners(usage.data.days,7):null;
 const rows=usage?.data?newLearnerRows(usage.data.days):[];
 const schools=growth?.data?.status==='ready'?growth.data:null;
 const collecting=growth?.data?.status==='collecting';
 const week=signups?.data?recentSignups(signups.data.signups,signups.data.captured_at,7):null;
 const cases=schools?.journey?.support_summary;
 const waiting=(load:Load<unknown>|null)=>!load?'Laden…':load.error?'Niet beschikbaar':undefined;

 return <>
  {schools&&schools.attention.length>0&&<Banner tone="warn">{schools.attention.length===1?'1 rijschool heeft':`${schools.attention.length} rijscholen hebben`} aandacht nodig.</Banner>}
  <Kpis>
   <Kpi label={!learners||learners.latestDay===today?'Nieuwe leerlingen vandaag':`Nieuwe leerlingen · ${day(learners.latestDay)}`} value={learners?learners.today.total:'—'}
    note={learners?`${learners.today.withoutSchool} zonder rijschool · ${learners.today.withSchool} met rijschool`:waiting(usage)??'Nog geen dagcijfers'}/>
   <Kpi label="Zonder rijschool · 7 dagen" value={learners?learners.period.withoutSchool:'—'} tone={learners?'info':undefined}
    note={learners?'Nieuwe leerlingen die zich zelf aanmeldden':waiting(usage)??'Nog geen dagcijfers'}/>
   <Kpi label="Met rijschool · 7 dagen" value={learners?learners.period.withSchool:'—'}
    note={learners?'Nieuwe leerlingen gekoppeld aan een rijschool':waiting(usage)??'Nog geen dagcijfers'}/>
   <Kpi label="Nieuwe rijscholen · 7 dagen" value={week?week.length:'—'} tone={week&&week.length>0?'ok':undefined}
    note={week?'Inschrijvingen via de website':waiting(signups)}/>
  </Kpis>
  {learners&&learners.period.unknown>0&&<Note>Daarnaast {learners.period.unknown} nieuwe {learners.period.unknown===1?'leerling':'leerlingen'} in 7 dagen waarvan niet is vastgelegd of er een rijschool bij hoorde.</Note>}

  <Grid>
   <Panel id="leerlingen-per-dag" title="Nieuwe leerlingen per dag" note="Laatste 7 dagen, ingedeeld bij aanmelding."
    actions={<Link className={local.more} href="/support/dashboard/gebruikers">Groei en grafieken →</Link>}>
    {!usage?<StateMessage>Leerlingcijfers laden…</StateMessage>:usage.error?<StateMessage error={usage.error} onRetry={retry}/>
    :rows.length===0?<Empty>Er zijn nog geen dagcijfers beschikbaar.</Empty>
    :<div className={kit.tableWrap}><table className={kit.table}>
      <thead><tr><th scope="col">Dag</th><th scope="col" className={local.right}>Zonder rijschool</th><th scope="col" className={local.right}>Met rijschool</th><th scope="col" className={local.right}>Totaal</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.day}><th scope="row" className={local.day}>{row.day===today?'Vandaag':day(row.day)}</th>
       <td className={kit.num}>{row.withoutSchool}</td><td className={kit.num}>{row.withSchool}</td>
       <td className={kit.num}><strong>{row.total}</strong>{row.unknown>0&&<span className={local.unknown}> · {row.unknown} onbekend</span>}</td></tr>)}</tbody>
     </table></div>}
   </Panel>
   <Panel id="aandacht" title="Rijscholen die vastlopen" note="Nieuwe of stilgevallen rijscholen bij de laatste meting."
    actions={<Link className={local.more} href="/support/dashboard">Alle rijscholen →</Link>}>
    {!growth?<StateMessage>Rijscholen laden…</StateMessage>:growth.error?<StateMessage error={growth.error} onRetry={retry}/>
    :collecting||!schools?<Empty>De eerste meting moet nog worden verzameld. Er worden geen geschatte cijfers getoond.</Empty>
    :schools.attention.length===0?<Empty>Geen rijscholen die aandacht nodig hebben.</Empty>
    :<Rows>{schools.attention.map(item=><Row key={item.school_id} title={item.name} sub={attentionLabels[item.reason]}
      end={<Link className={local.more} href={`/support/${item.school_id}`}>Openen →</Link>}/>)}</Rows>}
   </Panel>
  </Grid>

  <Grid>
   <Panel id="nieuwe-rijscholen" title="Nieuwe rijscholen en waar ze staan" note="Inschrijvingen via de website, laatste 4 weken."
    actions={<Link className={local.more} href="/support/dashboard/inschrijvingen">Alle aanmeldingen →</Link>}>
    {!signups?<StateMessage>Inschrijvingen laden…</StateMessage>:signups.error?<StateMessage error={signups.error} onRetry={retry}/>
    :!signups.data||signups.data.signups.length===0?<Empty>Geen inschrijvingen in de laatste 4 weken.</Empty>
    :<><Rows>{newestSignups(signups.data.signups).slice(0,8).map(signup=><Row key={`${signup.created_at}:${signup.name}`} title={signup.name} sub={signup.city??undefined}
       meta={<time dateTime={signup.created_at}>{dayLabel(signup.created_at)}</time>} end={<Pill tone={stageTone(signup.stage)}>{stageLabels[signup.stage]}</Pill>}/>)}</Rows>
      {signups.data.signups.length>8&&<Note>{signups.data.signups.length-8} eerdere inschrijvingen staan bij Alle aanmeldingen.</Note>}</>}
   </Panel>
   <Panel id="hulpvragen" title="Hulpvragen" note="Vastgelegde vragen van rijscholen."
    actions={<Link className={local.more} href="/support/dashboard/journey">Hulpvragen openen →</Link>}>
    {!growth?<StateMessage>Hulpvragen laden…</StateMessage>:growth.error?<StateMessage error={growth.error} onRetry={retry}/>
    :!cases?<Empty>De stand van de hulpvragen is hier nu niet beschikbaar. Open Hulpvragen voor het overzicht.</Empty>
    :<Kpis columns={2}>
      <Kpi label="Openstaand" value={cases.open} note="Nog niet afgerond"/>
      <Kpi label="Vandaag of eerder opvolgen" value={cases.due} tone={cases.due>0?'warn':undefined} note="Opvolgdatum is vandaag of verstreken"/>
     </Kpis>}
   </Panel>
  </Grid>

  <div className={local.refresh}><Button onClick={retry}>Vernieuwen</Button></div>
  <Footer>
   {usage?.data&&<>Leerlingen bijgewerkt: {usageDate(usage.data.captured_at)}. </>}
   {schools&&<>Rijscholen gemeten: {usageDate(schools.captured_at)}. </>}
   Testaccounts en testscholen tellen niet mee. Alle tijden Nederlandse tijd.
  </Footer>
 </>;
}
