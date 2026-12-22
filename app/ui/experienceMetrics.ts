import { addDays, parts } from '../../src/rules/time';
import { pAt, type SaleRecord } from '../../src/rules/results';
import type { LogEvent } from '../../src/rules/types';
type Scope = 'Total'|'Standard'|'Trial';

export function calendarIndex(at:number,tz:string) {
  const p=parts(at,tz);
  return Date.UTC(p.y,p.m-1,p.d)/86400000;
}

export function paceSeries(sales:Pick<SaleRecord,'at'|'prodAt'|'alp'|'alpType'>[], start:number, days:number, tz:string, scope:Scope) {
  const bins=Array<number>(days).fill(0);
  const first=calendarIndex(start,tz), end=addDays(start,days,tz);
  for (const sale of sales) {
    const at=pAt(sale);
    if(at<start || at>=end || (scope!=='Total' && sale.alpType!==scope)) continue;
    bins[calendarIndex(at,tz)-first]+=sale.alp;
  }
  let total=0;
  return bins.map(amount=>total+=amount);
}

type EventRow=Pick<LogEvent,'contactId'|'at'|'kind'|'count'|'reach'|'first'|'last'|'list'> & {dials?:number};
export type ReachFilter={list?:string;slot?:string;weekday?:string;hour?:string;attempt?:number;cap?:number};

export function matchingContacts(log:EventRow[],range:{from:number;to:number},filter:ReachFilter,tz:string){
  const grouped=new Map<string,{name:string;id:string;dials:number;reached:number}>();
  for(const e of log){
    if(e.at<range.from || e.at>=range.to || (e.kind!=='Dial' && !(e.kind==='Tag' && e.reach))) continue;
    if(filter.list!=null && (e.list || '(none)')!==filter.list) continue;
    if(filter.attempt!=null && Math.min(e.dials??0,filter.cap??Infinity)!==filter.attempt) continue;
    if(filter.weekday && ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][parts(e.at,tz).wd]!==filter.weekday) continue;
    if(filter.hour!=null && String(parts(e.at,tz).h)!==filter.hour) continue;
    if(filter.slot){
      const p=parts(e.at,tz);
      if(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][p.wd]+'|'+p.h!==filter.slot) continue;
    }
    const row=grouped.get(e.contactId) ?? {name:[e.first,e.last].filter(Boolean).join(' ')||'Unknown contact',id:e.contactId,dials:0,reached:0};
    if(e.kind==='Dial') row.dials+=e.count;
    else row.reached++;
    grouped.set(e.contactId,row);
  }
  return [...grouped.values()].sort((a,b)=>b.dials-a.dials || a.name.localeCompare(b.name));
}
