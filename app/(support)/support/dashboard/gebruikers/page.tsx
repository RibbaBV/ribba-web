'use client';
import Link from 'next/link';
import {useSupportToken} from '../../client';
import {Page,PageHeader} from '../../ui/kit';
import Overview from './overview';
export default function UsersPage(){
 const {token,status,isCurrentToken}=useSupportToken();
 return <Page><PageHeader eyebrow="Ribba · alleen eigenaar" title="Leerlingen." subtitle="Alle leerlingen met en zonder actieve rijschool. Bekijk daaronder de groei en activiteit per periode."/>
 {token?<Overview key={token} token={token} isCurrentToken={isCurrentToken}/>:status==='laden'?<p role="status">Sessie controleren…</p>:<p>Log in met tweefactor om dit overzicht te bekijken. <Link href="/support">Inloggen</Link></p>}</Page>;
}
