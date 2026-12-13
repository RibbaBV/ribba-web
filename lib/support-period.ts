import { amsterdamDay, nextDay } from './conversion-metrics';

export const dagenLabel = (days:number) => days === 1 ? '1 dag' : days + ' dagen';
export const presets = ['Vandaag','Gisteren','7 dagen','30 dagen','90 dagen'] as const;
export type Choice = typeof presets[number] | {from:string;to:string};
export type Period = ReturnType<typeof resolvePeriod>;

export function validRange(from:string,to:string,today:string) {
  return [from,to].every(day => /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && nextDay(day,0)===day) &&
    from<=to && to<=today && from>=nextDay(today,-90) && to<nextDay(from,90);
}

export function resolvePeriod(choice:Choice,today=amsterdamDay(Date.now())) {
  const end=choice==='Vandaag'?today:nextDay(today,-1);
  const count=typeof choice==='string'?parseInt(choice)||1:1;
  const {from,to}=typeof choice==='string'?{from:nextDay(end,1-count),to:end}:choice;
  const days=(Date.parse(to)-Date.parse(from))/86400000+1;
  const format=(day:string)=>new Date(day+'T12:00Z').toLocaleDateString('nl-NL',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Amsterdam'});
  const label=from===to?format(to):format(from)+' – '+format(to);
  return {from,to,days,today,label,query:'van='+from+'&tot='+to+'&peildag='+today,includesToday:to===today};
}

export function readPeriod(params:URLSearchParams) {
  const from=params.get('van')??'',to=params.get('tot')??'';
  const today=amsterdamDay(Date.now());
  return validRange(from,to,today)?resolvePeriod({from,to},today):null;
}
