'use client';
import {createContext,useContext,useState,useEffect,type ReactNode} from 'react';
import {amsterdamDay,nextDay} from '@/lib/conversion-metrics';
import {presets,resolvePeriod,validRange,type Choice,type Period} from '@/lib/support-period';
import css from './period.module.css';

const Context=createContext<{choice:Choice;period:Period;choose:(choice:Choice)=>void}|null>(null);
export function PeriodProvider({children}:{children:ReactNode}) {
  const [choice,choose]=useState<Choice>('7 dagen');
  const [today,setToday]=useState(()=>amsterdamDay(Date.now()));
  useEffect(()=>{
    const tick=()=>setToday(amsterdamDay(Date.now()));
    const timer=setInterval(tick,15000);
    window.addEventListener('focus',tick);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',tick)};
  },[]);
  const current=typeof choice==='object'&&!validRange(choice.from,choice.to,today)?'7 dagen':choice;
  return <Context.Provider value={{choice:current,choose,period:resolvePeriod(current,today)}}>{children}</Context.Provider>;
}
export function usePeriod(){
  const state=useContext(Context);
  if(!state)throw new Error('Periode ontbreekt');
  return state.period;
}
export function PeriodBar(){
  const {period,choice,choose}=useContext(Context)!;
  const {from,to,today,label,includesToday}=period;
  const [draft,setDraft]=useState<{from:string;to:string}|null>(null);
  const earliest=nextDay(today,-90);
  function shift(amount:number){choose({from:nextDay(from,amount),to:nextDay(to,amount)});setDraft(null)}
  return <div className={css.bar}>
    <div role="group" aria-label="Periode">
      {presets.map(name=><button key={name} aria-pressed={choice===name} onClick={()=>{choose(name);setDraft(null)}}>{name}</button>)}
      <button aria-expanded={!!draft} aria-pressed={typeof choice==='object'} onClick={()=>setDraft(draft?null:{from,to})}>Zelf kiezen</button>
    </div>
    <div>
      <button aria-label="Eén dag terug" disabled={from<=earliest} onClick={()=>shift(-1)}>‹</button>
      <strong aria-live="polite">{label}</strong>
      <button aria-label="Eén dag verder" disabled={includesToday} onClick={()=>shift(1)}>›</button>
      <small>Nederlandse tijd{includesToday?' · vandaag is voorlopig':''}</small>
    </div>
    {draft&&<form onSubmit={e=>{e.preventDefault();if(validRange(draft.from,draft.to,today)){choose(draft);setDraft(null)}}}>
      <label>Van <input required type="date" min={earliest} max={today} value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
      <label>Tot en met <input required type="date" min={draft.from} max={today} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
      <button disabled={!validRange(draft.from,draft.to,today)}>Toepassen</button>
      <small>Kies maximaal 90 dagen.</small>
    </form>}
  </div>
}
