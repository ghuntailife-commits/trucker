import type {Contact,LogEvent} from '../rules/types';
import {DAY_MS,localHour,contactTz,addDays,startOfDay,dayKey,md} from '../rules/time';
import {fmtPhone} from './phones';
import {tagKind} from '../rules/tags';

export const signals = {duplicate:'Shared number', fatigue:'3+ calls in 48h', idle:'Untouched 7+ days', quality:'Missing details', quiet:'Outside hours'};
export type Signal=keyof typeof signals;
export function contactSignals(contacts:Contact[],log:LogEvent[],now:number,hours:[number,number]|null){
 const flags=new Map<string,Signal[]>(), recent=new Map<string,number>(), seen=new Map<string,string>(), clocks=new Map<string,number>();
 for(const e of log)if(e.kind==='Dial'&&e.at>=now-2*DAY_MS&&e.at<=now)recent.set(e.contactId,(recent.get(e.contactId)??0)+(e.count||1));
 for(const c of contacts){
   const list:Signal[]=[]; flags.set(c.id,list);
   const numbers=new Set([c.phone,c.backup,c.spouse?.phone].map(n=>fmtPhone(n ?? '')).filter((n):n is string=>!!n));
   for(const n of numbers){
     const other=seen.get(n);
     if(other && other!==c.id){
       if(!flags.get(other)?.includes('duplicate'))flags.get(other)?.push('duplicate');
       if(!list.includes('duplicate'))list.push('duplicate');
     }else seen.set(n,c.id);
   }
   if(!c.first?.trim()||!c.last?.trim()||!c.state||!c.zone||c.zone==='?'||!numbers.size)list.push('quality');
   if((recent.get(c.id)??0)>=3)list.push('fatigue');
   if(!c.dials&&tagKind(c.tag)==='none'&&c.addedAt&&now-c.addedAt>=7*DAY_MS)list.push('idle');
   if(hours&&c.zone&&c.zone!=='?'){
     const z=contactTz(c);
     if(!clocks.has(z))clocks.set(z,localHour(now,c));
     const h=clocks.get(z)!;
     if(h<hours[0]||h>=hours[1])list.push('quiet');
   }
 }
 return flags;
}
export function weekOfCalls(log:LogEvent[],ids:Set<string>,now:number,tz:string){
 const today=startOfDay(now,tz);
 const days=Array.from({length:7},(_,i)=>{const at=addDays(today,i-6,tz);return {date:md(at,tz),key:dayKey(at,tz),dials:0,reached:0};});
 const byDay=new Map(days.map(day=>[day.key,day]));
 for(const e of log){
   if(e.at<now-8*DAY_MS||e.at>now||!ids.has(e.contactId))continue;
   const day=byDay.get(dayKey(e.at,tz));
   if(!day)continue;
   if(e.kind==='Dial')day.dials+=e.count||1;
   if(e.kind==='Tag'&&e.reach)day.reached++;
 }
 return days;
}
