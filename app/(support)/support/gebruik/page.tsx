'use client';
// /support/gebruik — "Gebruik van de app" (10 nov 2026).
//
// Toont alleen aantallen uit app_events: actieve gebruikers, schermen, knoppen
// en de plannen-trechter. Nooit wie wat deed. Zie lib/app-gebruik.ts en
// app/api/support/gebruik/route.ts.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {PeriodBar,usePeriod} from '../ui/period';
import type {Segment} from '@/lib/conversion-metrics';
import ConversieDashboard from './conversie-dashboard';
import { useSupportToken } from '../client';
import {
  rolLabel, schermLabel, knopLabel,
  type AppGebruik,
} from '@/lib/app-gebruik';

import styles from '../support-design.module.css';
import { Empty, Page, PageHeader, Segmented, StateMessage, kit } from '../ui/kit';
import local from './gebruik.module.css';

export default function GebruikPage() {
  const [tab,setTab]=useState<'Appgebruik'|'Terugkeer'|'Conversie'>(()=>
    typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('rapport')==='terugkeer'?'Terugkeer':'Appgebruik');
  const [segment,setSegment]=useState<Segment>('leerlingen');
  const [intern,setIntern]=useState(false);
  const {query,label}=usePeriod();
  const filters=query+'&doelgroep='+segment+(intern?'&intern=1':'');
  const { token, status, isCurrentToken } = useSupportToken();
  return <Page>
    <PageHeader eyebrow="Ribba · support" title="Appgebruik" subtitle="Bekijk wat gebruikers openen, welke stappen ze zetten en wanneer ze terugkomen." />
    {token ? <>
      <PeriodBar/>
      <div className={local.keuze}>
        <Segmented label="Doelgroep" options={['leerlingen','rijscholen'] as const} value={segment} onChange={setSegment} format={v=>v==='leerlingen'?'Leerlingen':'Rijscholen'}/>
        <label className={kit.inlineField}><input type="checkbox" checked={intern} onChange={e=>setIntern(e.target.checked)}/>Test- en pilotscholen meetellen</label>
      </div>
      <Segmented label="Rapport" options={['Appgebruik','Terugkeer','Conversie'] as const} value={tab} onChange={setTab}/>
      {tab==='Appgebruik'?<Gebruik token={token} isCurrentToken={isCurrentToken} filters={filters} label={label}/>:
        <ConversieDashboard token={token} isCurrentToken={isCurrentToken} filters={filters} tab={tab}/>}
    </>
      : status === 'laden' ? <p role="status">Sessie controleren…</p>
      : <div className={kit.state}><p>Log opnieuw in om dit overzicht te openen.</p><Link href="/support" className={styles.quietButton}>Inloggen</Link></div>}
  </Page>;
}

function Gebruik({token,isCurrentToken,filters,label}:{token:string;isCurrentToken:(t:string)=>boolean;filters:string;label:string}){
 const [poging,opnieuw]=useState(0);
 const [stand,setStand]=useState<{sleutel:string;data?:AppGebruik;fout?:string;at?:string}|null>(null);
 const sleutel=token+'|'+filters;
 useEffect(()=>{
   const controller=new AbortController();
   void fetch('/api/support/gebruik?'+filters,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
    .then(async res=>({res,body:await res.json()}))
    .then(({res,body})=>{
      if(!controller.signal.aborted&&isCurrentToken(token))
        setStand({sleutel,...(res.ok?{data:body,at:new Date().toLocaleTimeString('nl-NL',{timeZone:'Europe/Amsterdam'})}:{fout:body.error??'Laden mislukt.'})});
    }).catch(()=>{if(!controller.signal.aborted&&isCurrentToken(token))setStand({sleutel,fout:'Geen verbinding. Probeer opnieuw.'})});
   return ()=>controller.abort();
 },[token,filters,poging,sleutel,isCurrentToken]);
 const zichtbaar=stand?.sleutel===sleutel?stand:null;
 const d=zichtbaar?.data;
 useEffect(()=>{
   const timer=setInterval(()=>{if(document.visibilityState==='visible')opnieuw(n=>n+1)},300_000);
   return ()=>clearInterval(timer);
 },[]);
 return <>
      <div className={local.keuze} style={{marginTop:16}}><strong>{label}</strong>{zichtbaar?.at&&<small>Bijgewerkt om {zichtbaar.at}</small>}<button className={kit.button} onClick={()=>opnieuw(n=>n+1)}>Verversen</button></div>
    {!d ? <StateMessage error={zichtbaar?.fout} onRetry={() => opnieuw(n => n + 1)}>Gebruik laden…</StateMessage> : <>
      <p className={kit.note}>{d.totaal.gebeurtenissen.toLocaleString('nl-NL')} handelingen van {d.totaal.gebruikers} unieke gebruikers · {label}</p>

      <section className={local.block} aria-labelledby="scherm-titel">
        <h3 id="scherm-titel">Meest geopende schermen · {label}</h3>
        <Tabel key={filters} kop={['Scherm', 'Rol', 'Keer geopend', 'Door gebruikers']}
          rijen={d.schermen.map(s => [schermLabel(s.scherm), rolLabel(s.rol), s.keer, s.gebruikers])} />
      </section>

      <section className={local.block} aria-labelledby="knop-titel">
        <h3 id="knop-titel">Meest getikte knoppen · {label}</h3>
        <Tabel key={filters} kop={['Knop', 'Op scherm', 'Rol', 'Keer getikt', 'Door gebruikers']}
          rijen={d.knoppen.map(k => [knopLabel(k.element).naam, schermLabel(k.scherm), rolLabel(k.rol), k.keer, k.gebruikers])} />
      </section>

      <details className={kit.explainer}><summary>Wat meten we precies?</summary>
        <p>De app legt vast welk scherm iemand opent en op welke knop hij tikt, met rol, toestel en app-versie. Wat iemand intypt wordt nooit vastgelegd. Knoppen heten naar hun vaste naam in de app (bijvoorbeeld <code>home-les-plannen</code>) of naar de vertaalsleutel van hun tekst; zonder vaste naam staat er &ldquo;Knop zonder vaste naam&rdquo;.</p>
        <p>Proeven vanuit de ontwikkelversie tellen nooit mee. Test- en pilotscholen alleen als je dat hierboven aanzet. Gegevens worden na 90 dagen automatisch verwijderd.</p>
        <p>Dit detailoverzicht bevat losse scherm- en knoptellingen. Onder Conversie zie je hoeveel gebruikers een volgende stap zetten.</p>
      </details>
    </>}
  </>;
}

function Tabel({ kop, rijen }: { kop: string[]; rijen: (string | number)[][] }) {
  const [sort,setSort]=useState<{index:number;direction:number}|null>(null);
  const ordered=sort?[...rijen].sort((a,b)=>sort.direction*String(a[sort.index]).localeCompare(String(b[sort.index]),'nl',{numeric:true})):rijen;
  if (rijen.length === 0) return <Empty>Nog geen gegevens in deze periode.</Empty>;
  return <div tabIndex={0} role="region" aria-label="Appgebruik" className={kit.tableWrap}><table className={kit.table}>
    <thead><tr>{kop.map((k,index) => <th key={k} scope="col" aria-sort={sort?.index===index?(sort.direction===1?'ascending':'descending'):'none'}>
      <button className={local.sort} onClick={()=>setSort({index,direction:sort?.index===index?-sort.direction:1})}>{k} {sort?.index===index?(sort.direction===1?'↑':'↓'):'↕'}</button>
    </th>)}</tr></thead>
    <tbody>{ordered.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'number' ? kit.num : undefined}>{c}</td>)}</tr>)}</tbody>
  </table></div>;
}
