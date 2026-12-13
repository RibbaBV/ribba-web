'use client';
import { useEffect, useState } from 'react';
import { metricValue, linePaths, rollingRate, type ConversionReport, type DailyPoint, type Metric } from '@/lib/conversion-metrics';
import {usePeriod} from '../ui/period';
import {Button,StateMessage,Kpi,Kpis,Panel,Note} from '../ui/kit';
import styles from './conversies.module.css';

type Tab='Terugkeer'|'Conversie';
export default function ConversieDashboard({token,isCurrentToken,filters,tab}:{
 token:string;isCurrentToken:(token:string)=>boolean;filters:string;tab:Tab;
}){
 const [revision,refresh]=useState(0);
 const [response,setResponse] = useState<{key:string;data?:ConversionReport;error?:string;denied?:boolean}|null>(null);
 const key = `${token}|${filters}`;
 useEffect(() => { const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh(n=>n+1)},300_000);return()=>clearInterval(timer); },[]);
 useEffect(()=>{
  const controller = new AbortController();
  void fetch(`/api/support/gebruik/conversies?${filters}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:controller.signal})
   .then(async res=>({res,body:await res.json()})).then(({res,body})=>{if(!controller.signal.aborted&&isCurrentToken(token))setResponse({key,...(res.ok?{data:body}:{error:res.status===403?'Het conversiedashboard is beschikbaar voor accounts met eigenaartoegang. Het bestaande gebruiksoverzicht staat hieronder.':body.error??'Conversies laden mislukt.',denied:res.status===403})});})
   .catch(()=>{if(!controller.signal.aborted&&isCurrentToken(token))setResponse({key,error:'Geen verbinding. Probeer het opnieuw.'});});
  return()=>controller.abort();
 },[token,filters,revision,key,isCurrentToken]);
 const visible=response?.key===key?response:null;
 return <>
  <div className={styles.toolbar}>
   <Button onClick={()=>refresh(n=>n+1)}>Verversen</Button>
  </div>
  {visible?.data?<ConversieOverzicht key={filters+tab} tab={tab} data={visible.data}/>:
    <StateMessage error={visible?.error} onRetry={visible?.denied?undefined:()=>refresh(n=>n+1)}>Appgebruik laden…</StateMessage>}
 </>;
}
const shortDate=(date:string)=>new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));

function display(metric:Metric) {
 const last=metric.daily.at(-1);
 if(metric.current!==null)return metricValue(metric.current,metric.unit);
 if(last?.value!=null && last.provisional)return metricValue(last.value,metric.unit)+'*';
 if(metric.daily.some(p=>p.reason==='unavailable'))return 'Niet beschikbaar';
 if(metric.daily.some(p=>p.reason==='maturing'||p.provisional))return 'Nog te vroeg';
 if(metric.daily.some(p=>p.reason==='empty'))return 'Geen starters';
 return 'Geen meting';
}

export function ConversieOverzicht({data,tab='Conversie'}:{data:ConversionReport;tab?:Tab}){
 const {label}=usePeriod();
 const [selected,setSelected]=useState('');
 const metrics=data.metrics.filter(m=>tab==='Terugkeer'?m.id.startsWith('retention'):
  !m.id.startsWith('retention')&&m.evidence!=='missing'&&
  (data.segment==='rijscholen'||!['payment_receipts','referral'].includes(m.id)));
 const metric=metrics.find(m=>m.id===selected)??metrics[0];
 const incomplete=Object.values(data.quality.sourceStates).some(s=>s.status!=='ready');
 return <>
  {incomplete&&<p role="alert">Een deel van de cijfers kon niet worden geladen. Probeer opnieuw.</p>}
  <Panel id="resultaten" title={tab+' · '+label} note={'Bijgewerkt '+new Date(data.capturedAt).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'})}>
    {tab==='Terugkeer'?<Note>Van de gebruikers die op een dag actief waren, hoeveel openden de app precies 1, 7 of 30 dagen later weer? Alleen volledig verstreken meetdagen tellen mee.</Note>:
     <Note>Een geopend scherm laat zien tot welke stap iemand kwam. Een geopend formulier kan nog onafgemaakt zijn.</Note>}
    <Kpis columns={3}>{metrics.map(m=><Kpi key={m.id} label={m.id.startsWith('retention')?'Terug na '+m.id.slice(9)+(m.id==='retention1'?' dag':' dagen'):m.title}
      value={display(m)} note={m.current!==null?
       (m.unit==='percent'?m.numerator+' van '+m.denominator+' · ':'')+m.sampleDays+(m.sampleDays===1?' volledige meetdag':' volledige meetdagen'):
       m.daily.at(-1)?.provisional?'Wacht tot de meetdag voorbij is':m.daily.some(p=>p.reason==='empty')?'Niemand begon aan deze stap':'Onvoldoende gegevens'}/>)}</Kpis>
    <Note>* Voorlopig. Eén gebruiker kan op meerdere dagen meetellen. {data.historyStart?'Appmetingen sinds '+new Date(data.historyStart).toLocaleDateString('nl-NL',{timeZone:'Europe/Amsterdam'})+'. De eerste dag is onvolledig.':'Geen meetgeschiedenis beschikbaar.'}</Note>
  </Panel>
  {metric&&<section className={styles.chartPanel}>
   <div className={styles.chartHeader}><h2>Per dag · {label}</h2>
    <label className={styles.selectLabel}>Meting<select value={metric.id} onChange={e=>setSelected(e.target.value)}>
     {metrics.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
   </div>
   <p>{metric.definition}</p>
   <Trend key={metric.id} metric={metric}/>
   <Note>{metric.previous===null?'Geen vergelijkbare vorige periode.':
    `Vergelijking over ${metric.previousDays} overeenkomstige dagen · ${metricValue(metric.comparisonCurrent,metric.unit)} tegenover ${metricValue(metric.previous,metric.unit)} in de vorige periode.`}</Note>
  </section>}
  <details className={styles.quality}><summary>Wat kunnen we nog niet meten?</summary>
   {data.metrics.filter(m=>m.evidence==='missing').map(m=><p key={m.id}>{m.title} · {m.next}</p>)}
  </details>
 </>;
}
function Trend({metric}:{metric:Metric}){
 const [index,setIndex]=useState(metric.daily.length-1), [smooth,setSmooth]=useState(false);
 const points=metric.daily, observed=points[index], valid=points.filter(p=>p.value!==null);

 const max=metric.unit==='percent'?100:Math.max(1,...valid.map(p=>p.value??0));
 const width=880,height=220,padding=8;
 const paths=linePaths(points.map(p=>p.value),width,height,max);
 const rolling=rollingRate(points);
 const x=points.length<=1?width/2:index/(points.length-1)*width;
 const describe=(p:DailyPoint)=>p.reason==='before_history'?'Geen volledige meetdag':p.reason==='unavailable'?'Bron ontbreekt':p.reason==='maturing'?`Meetdag nog niet voorbij · ${p.denominator??'—'} starters`:p.value===null?'Geen starters op deze dag':`${metricValue(p.value,metric.unit)}${metric.unit==='percent'?` · ${p.numerator}/${p.denominator}`:` · ${p.numerator} waarnemingen`}${p.provisional?' · voorlopig':''}`;
 return <>{!valid.length&&<div className={styles.noData}><strong>{metric.evidence==='missing'?'Deze conversie is nog niet meetbaar.':'Nog geen meetbare dagpunten.'}</strong><p>{metric.next}</p><p>Ontbrekende historie en lege cohorten worden niet als 0% getekend.</p></div>}{valid.length>0&&<><div className={styles.chartLegend}><span>Dagelijks · {metric.unit==='percent'?'conversiepercentage':'aantal'}</span>{metric.unit==='percent'&&<label><input type="checkbox" checked={smooth} onChange={e=>setSmooth(e.target.checked)}/> 7-daags gewogen gemiddelde</label>}</div>
  <div className={styles.plot} onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect();setIndex(Math.max(0,Math.min(points.length-1,Math.round((e.clientX-box.left)/box.width*(points.length-1)))));}}>
   <svg viewBox={`-${padding} -${padding} ${width+padding*2} ${height+padding*2}`} role="img" aria-label={`${metric.title}, dagelijkse lijn. Ontbrekende dagen zijn onderbroken. Gebruik de dagkiezer voor de exacte teller en noemer.`}>
    {[0,.25,.5,.75,1].map(n=><line key={n} x1="0" x2={width} y1={n*height} y2={n*height} className={styles.gridline}/>)}
    {paths.map((d,i)=><path key={i} d={d} className={styles.line}/>)}
    {smooth&&linePaths(rolling,width,height,max).map((d,i)=><path key={i} d={d} className={styles.smoothLine}/>)}
    {points.map((p,i)=>p.value===null?null:<circle key={p.day} cx={points.length<=1?width/2:i/(points.length-1)*width} cy={height-(p.value/max)*height} r={i===index?6:4} className={p.provisional?styles.provisionalPoint:styles.point}><title>{p.day}: {describe(p)}</title></circle>)}
    {observed?.value!==null&&<line x1={x} x2={x} y1="0" y2={height} className={styles.cursor}/>}
   </svg><span className={styles.axisMax}>{metric.unit==='percent'?'100%':max}</span><span className={styles.axisMin}>0{metric.unit==='percent'?'%':''}</span>
  </div>
  <div className={styles.axisDates}><span>{shortDate(points[0].day)}</span><span>{shortDate(points[points.length-1].day)}</span></div></>}
  <label className={styles.dayPicker}>Dag bekijken<input aria-label="Dag bekijken" type="range" min="0" max={points.length-1} value={index} onChange={e=>setIndex(Number(e.target.value))}/></label>
  <p className={styles.observation} aria-live="polite"><strong>{shortDate(observed.day)}</strong><span>{describe(observed)}</span></p>
  {smooth&&rolling.every(v=>v===null)&&<p className={styles.smallSample}>Het 7-daagse gemiddelde verschijnt zodra zeven volledige meetdagen beschikbaar zijn. Het weegt tellers en noemers; het middelt geen losse percentages.</p>}
  <details className={styles.dayTable}><summary>Dagcijfers bekijken</summary><div className={styles.tableWrap}><table><thead><tr><th>Dag</th><th>Teller</th><th>Noemer</th><th>{metric.unit==='percent'?'Conversie':'Aantal'}</th><th>Status</th></tr></thead><tbody>{points.map(p=><tr key={p.day}><td>{p.day}</td><td>{p.numerator??'—'}</td><td>{p.denominator??'—'}</td><td>{metricValue(p.value,metric.unit)}</td><td>{p.reason==='maturing'?'Meetdag nog niet voorbij':p.provisional?'Voorlopig':p.reason==='before_history'?'Onbekende historie':p.reason==='unavailable'?'Bron ontbreekt':p.reason==='empty'?'Geen starters':'Volledig'}</td></tr>)}</tbody></table></div></details>
 </>;
}
