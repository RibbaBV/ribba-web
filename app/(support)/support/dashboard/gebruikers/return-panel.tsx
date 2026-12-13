'use client';
// "Komen leerlingen terug?" — twee cijfers uit het bestaande conversierapport.
// Geen eigen meting: dezelfde bron en definitie als Meer cijfers → Conversie.
import type {Period} from '@/lib/support-period';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Kpi,Kpis,Note,Panel,StateMessage} from '../../ui/kit';
import type {ConversionReport} from '@/lib/conversion-metrics';
import {returnRate,returnSourceReady} from '@/lib/support-today';

const percent=(value:number)=>`${value.toLocaleString('nl-NL',{maximumFractionDigits:1})}%`;

export default function ReturnPanel({token,isCurrentToken,period,refreshTrigger}:{token:string;isCurrentToken:(token:string)=>boolean;period:Period;refreshTrigger:number}){
 const span=period.query;
 const [attempt,setAttempt]=useState(0);
 const key=`${token}|${span}|${refreshTrigger}|${attempt}`;
 const [result,setResult]=useState<{key:string;data?:ConversionReport;error?:string}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(`/api/support/gebruik/conversies?${span}&doelgroep=leerlingen`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:controller.signal})
   .then(async res=>({res,body:await res.json()}))
   .then(({res,body})=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,...(res.ok?{data:body as ConversionReport}:{error:body.error??'Laden mislukt.'})});})
   .catch(()=>{if(!controller.signal.aborted&&isCurrentToken(token))setResult({key,error:'Geen verbinding. Probeer opnieuw.'});});
  return()=>controller.abort();
 },[token,isCurrentToken,span,key]);
 const current=result?.key===key?result:null;
 const data=current?.data;
 const cards=[['retention1','Komt de volgende dag terug'],['retention7','Komt na een week terug'],['retention30','Komt na 30 dagen terug']] as const;
 return <Panel id="terugkeer" title="Komen leerlingen terug?" note={`Van de leerlingen die op een dag de app gebruikten: hoeveel deden dat later opnieuw. Startdagen · ${period.label}`}
  actions={<Link href="/support/gebruik?rapport=terugkeer" style={{color:'var(--support-link, #a8ceff)',fontSize:13}}>Alle terugkeercijfers →</Link>}>
  {!data?<StateMessage error={current?.error} onRetry={()=>setAttempt(n=>n+1)}>Terugkeer laden…</StateMessage>
  :!returnSourceReady(data.quality?.sourceStates)?<StateMessage error="De appmetingen konden niet volledig worden gelezen. Er wordt geen terugkeer getoond." onRetry={()=>setAttempt(n=>n+1)}/>:<>
   <Kpis columns={3}>{cards.map(([id,label])=>{
    const rate=returnRate(data.metrics.find(metric=>metric.id===id));
    return <Kpi key={id} label={label} value={rate?percent(rate.percent):'—'} tone={rate?'ok':undefined}
     note={rate?`${rate.returned} van ${rate.active} · ${rate.fullDays} volledig gemeten ${rate.fullDays===1?'dag':'dagen'}`:'Nog te weinig volledig gemeten dagen'}/>;
   })}</Kpis>
   <Note>Dit telt nieuwe en bestaande leerlingen samen, op basis van schermen en knoppen in de app. Het is geen percentage van de nieuwe aanmeldingen. Iemand die op meerdere dagen actief was, telt op elk van die dagen mee.</Note>
  </>}
 </Panel>;
}
