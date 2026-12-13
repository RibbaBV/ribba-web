import type {UsageSummary,UserSelection} from '@/lib/support-usage';
import {Button,Kpi,Kpis,Note,Panel} from '../ui/kit';

type Props={
 totals?:UsageSummary['totals'];
 error?:string;
 stale?:boolean;
 open?:(filter:Partial<UserSelection>)=>void;
};

export default function LearnerTotals({totals,error,stale,open}:Props){
 const groups=[
  ['Totaal leerlingen','learners','all'],
  ['Met actieve rijschool','with_school','with_school'],
  ['Zonder actieve rijschool','without_school','without_school'],
 ] as const;
 return <Panel id="stand" title={stale?'Leerlingen · laatste meting':'Leerlingen · huidige stand'}
  note="Alle leerlingaccounts, onafhankelijk van de gekozen periode.">
  <Kpis columns={3}>{groups.map(([label,field,cohort])=>
   <Kpi key={field} label={label} value={totals?.[field]?.toLocaleString('nl-NL')??'—'}
    tone={field==='learners'?'info':undefined}
    note={open&&totals?<Button aria-label={label+' bekijken'} onClick={()=>open({kind:'learner',metric:'current',cohort})}>Bekijken</Button>:undefined}/>
  )}</Kpis>
  {!totals?<Note>{error?'Leerlingtotalen niet beschikbaar.':'Leerlingtotalen laden…'}</Note>:
   <Note>Zonder actieve rijschool omvat {totals.no_link} zonder koppeling, {totals.waitlist} op de wachtlijst en {totals.other_school_states} geslaagd, gestopt of geschorst.</Note>}
 </Panel>;
}
