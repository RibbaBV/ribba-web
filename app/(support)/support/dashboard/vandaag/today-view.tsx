'use client';
import LearnerTotals from '../learner-totals';
// De inhoud van "Vandaag": beveiligde bronnen naast elkaar.
// Elk blok laadt en faalt los van de andere; een storing toont nooit een nul.
import {PeriodBar,usePeriod} from '../../ui/period';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {attentionLabels,type GrowthDashboard} from '@/lib/owner-dashboard';
import {dayLabel,stageLabels,type SignupWeeks} from '@/lib/owner-signups';
import {usageDate,type UsageSummary} from '@/lib/support-usage';
import {newLearnerRows,newLearners,newestSignups} from '@/lib/support-today';

import {stageTone} from '../inschrijvingen/dashboard';
import {Banner,Button,Empty,Footer,Grid,Kpi,Kpis,Note,Panel,Pill,Row,Rows,StateMessage,kit} from '../../ui/kit';
import local from './vandaag.module.css';

type Load<T>={data?:T;error?:string};
const day=(value:string)=>new Date(`${value}T12:00:00Z`).toLocaleDateString('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short'});

/** Haalt één bestaande supportbron op binnen de huidige sessie; een nieuwe sessie ziet nooit oude data. */
export function useSource<T>(url:string,token:string,isCurrentToken:(token:string)=>boolean,attempt:number):Load<T>|null{
 const key=`${token}|${url}`;
 const [result,setResult]=useState<{key:string}&Load<T>|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(url,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:controller.signal})
   .then(async res=>({res,body:await res.json()}))
   .then(({res,body})=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,...(res.ok?{data:body as T}:{error:body.error??'Laden mislukt.'})});})
   .catch(()=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,error:'Geen verbinding. Probeer opnieuw.'});});
  return()=>controller.abort();
 },[url,token,isCurrentToken,key,attempt]);
 return result?.key===key?result:null;
}

export default function Today({token,isCurrentToken}:{token:string;isCurrentToken:(token:string)=>boolean}){
 const [attempt,setAttempt]=useState(0);
 const retry=()=>setAttempt(n=>n+1);
 const {query,today,label,days}=usePeriod();
 const usage=useSource<UsageSummary>(`/api/support/gebruikers?${query}`,token,isCurrentToken,attempt);
 const growth=useSource<GrowthDashboard|{status:'collecting'}>('/api/support/dashboard?days=7',token,isCurrentToken,attempt);
 const signups=useSource<SignupWeeks>(`/api/support/dashboard/signups?${query}`,token,isCurrentToken,attempt);

 const learners=usage?.data?newLearners(usage.data.days,days):null;
 const rows=usage?.data?newLearnerRows(usage.data.days,days):[];
 const schools=growth?.data?.status==='ready'?growth.data:null;
 const collecting=growth?.data?.status==='collecting';

 const activity=useSource<{northStar:{active:number|null};metrics:import('@/lib/conversion-metrics').Metric[]}>(`/api/support/gebruik/conversies?${query}&doelgroep=leerlingen`,token,isCurrentToken,attempt);
 const schoolPeriod=useSource<{active:number;new:number}>(`/api/support/dashboard?${query}`,token,isCurrentToken,attempt);
 const retention=activity?.data?.metrics.find(m=>m.id==='retention1');
 const help=useSource<{open:number;due:number}>('/api/support/dashboard/journey?summary=1',token,isCurrentToken,attempt);
 const cases=help?.data;
 const waiting=(load:Load<unknown>|null)=>!load?'Laden…':load.error?'Niet beschikbaar':undefined;

 return <>
  <LearnerTotals totals={usage?.data?.totals} error={usage?.error}/>
  <PeriodBar/>
  {schools&&schools.attention.length>0&&<Banner tone="warn">{schools.attention.length===1?'1 rijschool heeft':`${schools.attention.length} rijscholen hebben`} aandacht nodig.</Banner>}
  <Kpis columns={3}>
   <Kpi href="/support/dashboard/gebruikers" label="Nieuwe leerlingen" value={learners?learners.period.total:'—'}
    note={learners?`${learners.period.withoutSchool} zonder rijschool · ${learners.period.withSchool} met rijschool`:waiting(usage)??'Nog geen dagcijfers'}/>
   <Kpi href="/support/gebruik" label="Leerlingen met apphandelingen" value={activity?.data?.northStar.active??'—'} note={waiting(activity)??(activity?.data?.northStar.active==null?'Appmeting ontbreekt':'Unieke leerlingen met scherm- of knopgebruik')}/>
   <Kpi href="/support/gebruik?rapport=terugkeer" label="Volgende dag terug" value={retention?.current!=null?retention.current.toLocaleString('nl-NL',{maximumFractionDigits:1})+'%':'—'}
    note={waiting(activity)??(retention?.current!=null?`${retention.numerator} van ${retention.denominator} dagstarts`:'Nog geen volledige meting')}/>
   <Kpi href="/support/dashboard" label="Nieuwe rijscholen" value={schoolPeriod?.data?.new??'—'} note={waiting(schoolPeriod)??'Aangemaakte rijschoolaccounts'}/>
   <Kpi href="/support/dashboard" label="Actieve rijscholen" value={schoolPeriod?.data?.active??'—'} note={waiting(schoolPeriod)??'Minstens één les aangemaakt'}/>
   <Kpi href="/support/dashboard/journey" label="Hulpvragen · nu" value={cases?.open??'—'} note={waiting(help)??(cases?`${cases.due} op te volgen`:'Stand ontbreekt')}/>
  </Kpis>
  {(activity?.error||schoolPeriod?.error)&&<StateMessage error={activity?.error??schoolPeriod?.error} onRetry={retry}/>}
  {learners&&learners.period.unknown>0&&<Note>In het totaal zitten ook {learners.period.unknown} nieuwe {learners.period.unknown===1?'leerling':'leerlingen'} in deze periode waarvan niet is vastgelegd of er een rijschool bij hoorde.</Note>}

  <Grid>
   <Panel id="leerlingen-per-dag" title="Nieuwe leerlingen per dag" note={label+" · indeling bij aanmelding"}
    actions={<Link className={local.more} href="/support/dashboard/gebruikers">Groei en grafieken →</Link>}>
    {!usage?<StateMessage>Leerlingcijfers laden…</StateMessage>:usage.error?<StateMessage error={usage.error} onRetry={retry}/>
    :rows.length===0?<Empty>Er zijn nog geen dagcijfers beschikbaar.</Empty>
    :<div tabIndex={0} role="region" aria-label="Nieuwe leerlingen per dag" className={kit.tableWrap}><table className={kit.table}>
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
   <Panel id="nieuwe-rijscholen" title="Nieuwe rijscholen en waar ze staan" note={label+" · via de website"}
    actions={<Link className={local.more} href="/support/dashboard/inschrijvingen">Alle aanmeldingen →</Link>}>
    {!signups?<StateMessage>Inschrijvingen laden…</StateMessage>:signups.error?<StateMessage error={signups.error} onRetry={retry}/>
    :!signups.data||signups.data.signups.length===0?<Empty>Geen inschrijvingen in deze periode.</Empty>
    :<><Rows>{newestSignups(signups.data.signups).slice(0,8).map(signup=><Row key={`${signup.created_at}:${signup.name}`} title={signup.name} sub={signup.city??undefined}
       meta={<time dateTime={signup.created_at}>{dayLabel(signup.created_at)}</time>} end={<Pill tone={stageTone(signup.stage)}>{stageLabels[signup.stage]}</Pill>}/>)}</Rows>
      {signups.data.signups.length>8&&<Note>{signups.data.signups.length-8} eerdere inschrijvingen staan bij Alle aanmeldingen.</Note>}</>}
   </Panel>
   <Panel id="hulpvragen" title="Hulpvragen · huidige stand" note="Vastgelegde vragen van rijscholen."
    actions={<Link className={local.more} href="/support/dashboard/journey">Hulpvragen openen →</Link>}>
    {!help?<StateMessage>Hulpvragen laden…</StateMessage>:help.error?<StateMessage error={help.error} onRetry={retry}/>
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
