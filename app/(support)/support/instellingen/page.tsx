'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {getSupabase,useSupportToken} from '../client';
import {supportMfaDeadline} from '@/lib/support-session';
import {Page,PageHeader,Panel,Note,Button,StateMessage,kit} from '../ui/kit';

export default function Settings(){
  const {token,status}=useSupportToken();
  return <Page>
    <PageHeader title="Beveiliging" eyebrow="Ribba · instellingen" subtitle="Beheer de toegang tot Support op deze browser en je andere apparaten."/>
    {token?<Session key={token} token={token}/>:status==='laden'?<StateMessage>Sessie controleren…</StateMessage>:<Link href="/support">Inloggen</Link>}
  </Page>;
}

function Session({token}:{token:string}){
  const [expires,setExpires]=useState<number|null>();
  const [message,setMessage]=useState('');
  const [revoked,setRevoked]=useState<'local'|'global'|null>(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/support/trusted-browser',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw new Error();
        const body=await response.json();
        if(!controller.signal.aborted)setExpires(body.expiresAt);
      }).catch(()=>{if(!controller.signal.aborted)setMessage('Browserstatus kon niet worden gecontroleerd.')});
    return ()=>controller.abort();
  },[token]);
  async function logout(forget:'none'|'local'|'global'){
    if(busy)return;
    if(forget==='global'&&!window.confirm('Alle vertrouwde browsers vergeten en op alle apparaten uitloggen?'))return;
    setBusy(true);
    try{
      if(forget!=='none' && revoked!==forget && revoked!=='global'){
        const res=await fetch('/api/support/trusted-browser'+(forget==='global'?'?scope=all':''),{
          method:'DELETE',headers:{Authorization:'Bearer '+token}
        });
        if(!res.ok)throw new Error();
        setRevoked(forget);
        setExpires(null);
      }
      const {error}=await getSupabase().auth.signOut({scope:forget==='global'?'global':'local'});
      if(error)throw error;
      window.location.replace('/support');
    }catch{setMessage('De actie is niet volledig gelukt. Probeer opnieuw.');setBusy(false)}
  }
  const format=(at:number)=>new Date(at).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam',dateStyle:'long',timeStyle:'short'});
  const deadline=supportMfaDeadline(token);
  return <Panel id="browser" title="Deze browser" note="De termijn van 30 dagen begint bij verificatie en wordt niet verlengd door gebruik.">
    {expires===undefined?null:expires?<p>Vertrouwd tot {format(expires)} (Nederlandse tijd).</p>:<p>Deze browser is niet opgeslagen. Kies bij je volgende code ‘Onthoud deze browser 30 dagen’.</p>}
    {deadline&&<Note>Tweefactor voor de huidige sessie geldig tot uiterlijk {format(deadline)}.</Note>}
    <Note>Uitloggen houdt je voorkeur op deze browser. Kies vergeten om de volgende keer weer een code te vragen.</Note>
    <div className={kit.actions}>
      <Button disabled={busy} onClick={()=>logout('none')}>Hier uitloggen</Button>
      <Button disabled={busy} onClick={()=>logout('local')}>Deze browser vergeten en uitloggen</Button>
      <Button disabled={busy} onClick={()=>logout('global')}>Alle browsers vergeten en overal uitloggen</Button>
    </div>
    {message&&<p role="alert">{message}</p>}
  </Panel>;
}
