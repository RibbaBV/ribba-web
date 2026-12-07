'use client';
// /support/dashboard/techniek — appversies, PostHog-signalen en schoolkaarten.
// Dezelfde meting als Leerlingen; hier staan de details die je niet dagelijks nodig hebt.
import Link from 'next/link';
import {useSupportToken} from '../../client';
import {Page,PageHeader} from '../../ui/kit';
import Overview from '../gebruikers/overview';
export default function TechPage(){
 const {token,status,isCurrentToken}=useSupportToken();
 return <Page><PageHeader eyebrow="Ribba · alleen eigenaar" title="Appversies en techniek." subtitle="Welke appversie gebruikers hebben, waar de app hapert en hoe schoolkaarten zijn gekoppeld."/>
 {token?<Overview key={token} token={token} isCurrentToken={isCurrentToken} view="techniek"/>:status==='laden'?<p role="status">Sessie controleren…</p>:<p>Log in met tweefactor om dit overzicht te bekijken. <Link href="/support">Inloggen</Link></p>}</Page>;
}
