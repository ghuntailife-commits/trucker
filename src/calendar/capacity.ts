import { addDays, parts, zoned } from '../rules/time';
import type { WorkHours } from './grid';
import type { CalItem } from './events';

export function dayLoad(day:number, now:number, tz:string, hours:WorkHours,
  events:{start:number;end:number}[], bookings:CalItem[]){
  const {y,m,d,wd}=parts(day,tz);
  const until=addDays(day,1,tz);
  const clock=(min:number)=>min===1440?until:zoned(y,m,d,Math.floor(min/60),min%60,tz);
  const start=Math.max(now,clock(hours.start)), end=clock(hours.end);
  const total=hours.days.includes(wd)?Math.max(0,end-start):0;
  let busy=0, cursor=start;
  if(total) for(const e of events.filter(e=>e.start<end && e.end>start).sort((a,b)=>a.start-b.start)){
    const stop=Math.min(end,e.end);
    busy+=Math.max(0,stop-Math.max(cursor,e.start));
    cursor=Math.max(cursor,stop);
  }
  const ahead=bookings.filter(b=>b.kind==='appt'&&b.at>=Math.max(day,now)&&b.at<until);
  return {day,off:!hours.days.includes(wd),total:Math.round(total/60000),busy:Math.round(busy/60000),
    free:Math.round((total-busy)/60000),count:ahead.length,confirmed:ahead.filter(b=>b.label==='Confirmed').length};
}
export type DayLoad=ReturnType<typeof dayLoad>;
export function wasMoved(notes:string,at:number,tz:string){
  const last=notes.split(' | ').reverse().find(n=>/^\d+\/\d+: (Scheduled |Appointment moved )/i.test(n));
  if(!last||!/: Appointment moved /i.test(last))return false;
  const stamp=new Intl.DateTimeFormat('en-US',{timeZone:tz,month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}).format(at);
  return last.includes('to '+stamp);
}
