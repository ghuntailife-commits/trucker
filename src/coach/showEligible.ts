// Which saved call may be reviewed: a real Truckers booking, on a number nobody else holds, with a transcript that can be
// trusted. The AI review and AI Calibration both ask here, so the two can never disagree. Server only, and it only reads.
import type {SupabaseClient} from '@supabase/supabase-js';
import {digits10} from '../contacts/phones';
import {truckerList} from '../reports/showPatterns';
import type {SkipReason} from '../reports/showInsights';
import {tagKind} from '../rules/tags';
import type {LogEvent} from '../rules/types';
import {phoneForms} from '../twilio/server';
import {linesOf,speakerProblem} from './showAnalysis';
import {coverage,matchCall,type CallRow} from './showCall';
import {every,savedScope} from './showReviewStore';

/** Where a call is: the transcript event, and the booking's time and place in that month's history. Never what was said. */
export type Source={id:string;booked:number;index:number};
type Row={id:string;agent_id:string;payload:unknown;at:string;phone:string|null;call_id:string|null};
export type Eligible={data:Row;event:LogEvent;number:string;call:NonNullable<ReturnType<typeof matchCall>>;lines:string[];covers:'ok'|'unmeasured'};
export async function eligibleCall(db:SupabaseClient,agent:string,{id,booked,index}:Source):Promise<Eligible|{skip:SkipReason}|{error:string}>{
  const {data,error}=await db.from('quo_events').select('id,agent_id,payload,at,phone,call_id').eq('agent_id',agent)
    .eq('type','call.transcript.completed').eq('id',id).maybeSingle();
  if(error)return {error:'Could not read this call.'};
  if(!data||data.agent_id!==agent)return {skip:'unavailable'};
  const month=new Date(booked).toISOString().slice(0,7);
  const log=await db.from('kv').select('booking:value->'+index)
    .eq('key','dispatch-agent-'+agent).eq('part','l:'+month).maybeSingle();
  if(log.error)return {error:'Could not verify the booking.'};
  const event=(log.data as unknown as {booking?:LogEvent}|null)?.booking;
  const number=digits10(data.phone??'');
  if(!event||event.kind!=='Tag'||tagKind(event.tag)!=='scheduled'||!truckerList(event.list)||
     event.at!==booked||number.length!==10||digits10(event.phone)!==number)return {skip:'scope'};
  const eligible=async()=>{
    // A list saved between the two reads makes the first look inconclusive. Look once more, then give up.
    const scope=await savedScope(db,agent)??await savedScope(db,agent);
    if(!scope)return null;
    return scope.excludedContacts.has(event.contactId)||!scope.unique(number)?'scope' as const:scope.holds(event.contactId,number)?'ok' as const:'moved' as const;
  };
  const may=await eligible();
  if(!may)return {error:'Could not verify who has this number.'};
  if(may!=='ok')return {skip:may};
  // Read to the last row. A short answer could hide a second call, or another name for this one.
  // Every report of a call with this client counts, whenever it came in: a late one can carry the name that ties two together.
  const calls=(col:string,values:string[])=>every<CallRow>((from,to)=>db.from('quo_events').select('id,call_id,at,phone,payload',{count:'exact'})
    .eq('agent_id',agent).eq('type','call.completed').in(col,values).order('id').range(from,to));
  const [around,own]=await Promise.all([calls('phone',[...phoneForms(number),data.phone??'']),data.call_id?calls('call_id',[data.call_id]):[]]);
  if(!around||!own)return {error:'Could not verify call timing.'};
  const call=matchCall(data,[...new Map([...around,...own].map(r=>[r.id,r])).values()],number,booked);
  if(!call)return {skip:'unmatched'};
  const lines=linesOf(data.payload);
  if(lines.length<4)return {skip:'short'};
  if(lines.length>450)return {skip:'long'};
  if(speakerProblem(data.payload,lines,number))return {skip:'speakers'};
  const covers=coverage(data.payload,lines,call.seconds);
  if(covers==='incomplete')return {skip:'incomplete'};
  if(covers==='unclear')return {skip:'coverage'};
  return {data:data as Row,event,number,call,lines,covers};
}
