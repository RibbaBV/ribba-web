'use client';
// /support/dashboard/vandaag — de startpagina van het supportportaal.
//
// Beantwoordt in één scherm: wie is er nieuw (leerlingen met en zonder
// rijschool, rijscholen), wie loopt vast en welke hulpvraag ligt er nog.
import Link from 'next/link';
import {useSupportToken} from '../../client';
import {Page,PageHeader,StateMessage,kit} from '../../ui/kit';
import Today from './today-view';

export default function TodayPage(){
 const {token,status,isCurrentToken}=useSupportToken();
 return <Page>
  <PageHeader eyebrow="Ribba · alleen eigenaar" title="Dashboard" subtitle="Wie is er nieuw, wie loopt vast en welke hulpvraag ligt er nog."/>
  {token?<Today key={token} token={token} isCurrentToken={isCurrentToken}/>
   :status==='laden'?<StateMessage>Sessie controleren…</StateMessage>
   :<div className={kit.state}><p>Je supportsessie is verlopen of je bent niet ingelogd. Log in met je eigenaaraccount en tweefactor.</p><Link href="/support" className={kit.button}>Inloggen</Link></div>}
 </Page>;
}

