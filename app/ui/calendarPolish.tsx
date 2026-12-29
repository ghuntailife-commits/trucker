import type { DayLoad } from '../../src/calendar/capacity';
import type { CalItem } from '../../src/calendar/events';
import { TZ } from './shared';
import css from './calendarPolish.module.css';

const date=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:TZ});
const time=(n:number)=>n<60?n+'m':Math.floor(n/60)+'h'+(n%60?' '+n%60+'m':'');
export type Context={moved:boolean;/** the agent's latest appointment note */own?:string;note?:string;place?:string};
const labels={confirmed:['✓','Confirmed'],pending:['○','Unconfirmed'],moved:['↻','Rescheduled'],follow:['→','Follow-up'],callback:['☎︎','Callback']} as const;
export function status(it:CalItem,ctx?:Context):keyof typeof labels|undefined{
  if(it.kind==='followup')return 'follow';
  if(it.kind==='callback')return 'callback';
  if(it.kind!=='appt'||!['Booked','Confirm','Confirmed'].includes(it.label))return;
  return it.label==='Confirmed'?'confirmed':ctx?.moved?'moved':'pending';
}
export const badge=(key:ReturnType<typeof status>)=>key?labels[key]:undefined;
export function Meter({load}:{load:DayLoad}){
  return <span className={css.track} aria-hidden="true"><i style={{width:(load.total?load.busy/load.total*100:0)+'%'}}/></span>;
}
export function Capacity({loads,today,open}:{loads:DayLoad[];today:number;open:(day:number)=>void}){
  const visible=loads.filter(x=>x.day>=today);
  if(!visible.length)return null;
  return <section className={css.capacity} aria-label="Daily capacity">
    <header><b>Daily capacity</b><span>Presentations scheduled</span></header>
    {visible.map(l=><button type="button" key={l.day} onClick={()=>open(l.day)}
      title={'Open '+date.format(l.day)+' · '+l.count+' scheduled, '+l.confirmed+' confirmed'}>
      <span><strong>{l.day===today?'Today':date.format(l.day)}</strong><span>{l.count} booked · {l.confirmed} confirmed</span></span>
      <Meter load={l}/>
      <small>{l.off?'Outside working days':!l.total?'Working hours ended':time(l.busy)+' occupied · '+time(l.free)+' open'}</small>
    </button>)}
    <p>Remaining work hours include callbacks, personal events and timed Google events. Overlaps count once. Bookings include all upcoming presentations, even outside work hours.</p>
  </section>;
}
export function Legend(){
  return <div className={css.legend}>{Object.entries(labels).map(([k,[,name]])=><span key={k}><Mark kind={k as keyof typeof labels}/>{name}</span>)}</div>;
}

const paths={confirmed:'M3 8l3 3 7-7',pending:'M13 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0',moved:'M13 3v4H9 M13 7a5 5 0 1 0-1 4',follow:'M3 13L13 3M5 3h8v8',callback:'M6 3L2 7l4 4M2 7h8a4 4 0 0 1 4 4v2'};
export function Mark({kind}:{kind:keyof typeof labels}){
  return <b data-mark={kind} aria-hidden="true"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]}/></svg></b>;
}
