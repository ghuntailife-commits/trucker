// Which call a transcript belongs to, whether that call is the one the booking came from, and whether the transcript
// covers enough of it to review. Pure. The route does the reading.
import {digits10} from '../contacts/phones';

export type CallRow={id?:string;call_id:string|null;at:string;phone:string|null;payload:unknown};
type Rec={id?:unknown;completedAt?:string;answeredAt?:string;duration?:unknown;status?:unknown;dialogue?:unknown[]};
const rec=(p:unknown):Rec=>{const b=p as {data?:{resource?:Rec;object?:Rec}}|null;return b?.data?.resource??b?.data?.object??{}};
export const BEFORE=600_000,AFTER=300_000;
/** The booking is tapped during the call or within ten minutes of it. Same window as the report. */
export const nearBooking=(at:number,booked:number)=>at>=booked-BEFORE&&at<=booked+AFTER;
/** When the call ended: the phone company's own time when it is there, else when its report reached Dispatch. */
export const callEnd=(r:CallRow)=>{const own=Date.parse(rec(r.payload).completedAt??'');return Number.isFinite(own)?own:Date.parse(r.at)};
export function callSeconds(r:CallRow):number|undefined{
  const o=rec(r.payload),s=Number(o.duration??(Date.parse(o.completedAt??'')-Date.parse(o.answeredAt??''))/1000);
  return Number.isFinite(s)?s:undefined;
}
/** The one call behind this transcript, or null when that can't be shown. calls = finished calls with the transcript's
 *  call id, plus every finished call this agent had with the client. When a finished call is on file its own time
 *  decides. A transcript that merely arrived near the booking never overrides it. */
export function matchCall(tx:{call_id:string|null;at:string},calls:CallRow[],number:string,booked:number):{/** every id this call goes by, the main one first */ids:string[];seconds?:number;/** we can trust when it ended: the phone company's own end time is on file, or Dispatch's own dialer reported it as it ended */timed:boolean}|null{
  const names=(r:CallRow)=>[r.call_id,rec(r.payload).id].filter(Boolean).map(String);
  const key=(r:CallRow)=>r.call_id||String(rec(r.payload).id??r.id??'');
  const found=(rs:CallRow[],r:CallRow)=>({ids:[...new Set([key(r),...rs.filter(x=>key(x)===key(r)).flatMap(names),...(tx.call_id?[tx.call_id]:[])])],seconds:callSeconds(r),timed:rs.some(x=>key(x)===key(r)&&(Number.isFinite(Date.parse(rec(x.payload).completedAt??''))||(x.payload as {source?:string}|null)?.source==='twilio'))});
  const mine=tx.call_id?calls.filter(r=>names(r).includes(tx.call_id!)):[];
  const around=calls.filter(r=>digits10(r.phone??'')===number&&callSeconds(r)!==0&&nearBooking(callEnd(r),booked));
  const ids=new Set(around.map(key));
  if(ids.size>1)return null;   // two conversations with this number around one booking
  if(mine.length){
    if(mine.some(r=>digits10(r.phone??'')!==number))return null;
    const call=mine.reduce((a,b)=>(callSeconds(b)??0)>(callSeconds(a)??0)?b:a);
    if(callSeconds(call)===0||!nearBooking(callEnd(call),booked)||(ids.size===1&&!ids.has(key(call))))return null;
    return found(calls,call);
  }
  if(!nearBooking(Date.parse(tx.at),booked))return null;
  if(tx.call_id)return ids.size?null:{ids:[tx.call_id],timed:false};
  // No call id on the transcript: only safe when exactly one call fits. With none there is nothing to tie it to.
  return around.length?found(calls,around[0]):null;
}

/** When each turn was said, or null unless most turns carry times. */
function spansOf(o:Rec):number[][]|null{
  const turns=(Array.isArray(o.dialogue)?o.dialogue:[]).filter(Boolean) as {start?:unknown;end?:unknown}[];
  const spans=turns.flatMap(t=>{const a=t.start==null?NaN:Number(t.start),b=t.end==null?NaN:Number(t.end);return Number.isFinite(a)&&b>a?[[a,b]]:[]});
  return turns.length&&spans.length>=turns.length*.8?spans:null;
}
const longQuiet=(total:number)=>Math.max(90,total*.4);
/** The longest stretch in the middle of a call with nobody talking, in seconds, when it is long enough to wonder about.
 *  It can be a hold, so the call is still reviewed. It is only marked, and measured in validation. */
export function longestGap(payload:unknown,seconds?:number):number|undefined{
  const o=rec(payload),spans=spansOf(o)?.sort((a,b)=>a[0]-b[0]);
  if(!spans)return;
  let end=spans[0][1],gap=0;
  for(const [a,b] of spans){gap=Math.max(gap,a-end);end=Math.max(end,b)}
  const total=seconds&&seconds>0?seconds:Number(o.duration)>0?Number(o.duration):end;
  return gap>longQuiet(total)?Math.round(gap):undefined;
}

/** Whether the transcript covers the call.
 *  incomplete: something shows words are missing. unclear: too sparse to trust a "not detected". unmeasured: nothing to
 *  measure against. Silence and holds alone never count as missing: when turns carry times, only time spent talking counts.
 *  Every number here is an estimate until it is checked against calls people marked complete or not (showValidation). */
export function coverage(payload:unknown,lines:string[],seconds?:number):'ok'|'incomplete'|'unclear'|'unmeasured'{
  const o=rec(payload),words=lines.reduce((n,l)=>n+l.split(/\s+/).length-1,0);
  if(typeof o.status==='string'&&o.status&&!/^(?:completed?|done)$/i.test(o.status))return 'incomplete';
  const call=seconds&&seconds>0?seconds:undefined;
  // The transcript's own audio length counts silence too, so a big shortfall is audio nobody transcribed.
  const audio=o.dialogue&&typeof o.duration==='number'&&o.duration>0?o.duration:undefined;
  if(call&&audio&&call-audio>Math.max(60,call*.25))return 'incomplete';
  const spans=spansOf(o);
  if(spans){
    const talk=spans.reduce((n,[a,b])=>n+b-a,0);
    if(talk>=60&&words/(talk/60)<40)return 'incomplete';
    const total=call??audio;
    if(!total)return 'ok';
    const quiet=longQuiet(total),start=Math.min(...spans.map(x=>x[0])),end=Math.max(...spans.map(x=>x[1]));
    return start>quiet||total-end>quiet?'unclear':'ok';
  }
  if(!call)return 'unmeasured';
  // No turn times. The floor grows with the call, with the first minute free, so there is no jump at any length.
  return words<(call-60)/60*20?'unclear':'ok';
}
