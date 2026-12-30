import {db} from './supabase';
import {linesOf} from '../coach/showAnalysis';
import {digits10} from '../contacts/phones';
import type {Booking,Evidence} from '../reports/showPatterns';

// Read only the viewer's scoped event stream. This automatic step never sends data to an AI provider.
export async function showEvidence(agent:string,rows:Booking[],signal:AbortSignal){
  const eligible=rows.filter(r=>r.phone);
  if(!eligible.length)return [];
  const numbers=new Set(eligible.map(b=>b.phone)), out:Evidence[]=[];
  const from=new Date(Math.min(...eligible.map(b=>b.booked))-600000).toISOString();
  const until=new Date(Math.max(...eligible.map(b=>b.resolved))).toISOString();
  const slots=new Map(eligible.filter(b=>b.start).map(b=>[b.contactId+'|'+b.start,b]));
  if(slots.size){
    const ledger=await db().from('kv').select('value').eq('key','dispatch-reminders').eq('part',agent).abortSignal(signal).maybeSingle();
    if(ledger.error)throw Error('reminders');
    for(const [key,at] of Object.entries(ledger.data?.value?.sent??{})){
      const [id,start]=key.split('|'), b=slots.get(id+'|'+start);
      if(b&&typeof at==='number'&&at>=b.booked&&at<b.start!)out.push({id:'rem:'+key,at,phone:b.phone,type:'out',automatic:true});
    }
  }
  for(let offset=0;offset<20000;offset+=100){
    const {data,error}=await db().from('quo_events').select('id,agent_id,call_id,type,at,phone,payload,ai_note')
      .eq('agent_id',agent).in('type',['call.completed','call.transcript.completed','message.sent','message.delivered','message.received'])
      .gte('at',from).lt('at',until).order('at').order('id').range(offset,offset+99).abortSignal(signal);
    if(error||!data)throw Error('load');
    for(const row of data){
      const phone=digits10(row.phone??'');
      if(!numbers.has(phone)||row.agent_id!==agent)continue;
      const at=Date.parse(row.at);
      if(!Number.isFinite(at))continue;
      const o=row.payload?.data?.resource??row.payload?.data?.object??{};
      const common={id:row.id,phone,at};
      if(row.type==='call.completed'){
        const seconds=Number(o.duration??(Date.parse(o.completedAt)-Date.parse(o.answeredAt))/1000);
        out.push({...common,type:'call',call:row.call_id,note:row.ai_note,seconds:Number.isFinite(seconds)?seconds:undefined});
      }else if(row.type==='call.transcript.completed'){
        out.push({...common,type:'transcript',call:row.call_id,note:row.ai_note,text:linesOf(row.payload).join('\n')});
      }else{
        out.push({...common,type:row.type==='message.received'?'in':'out',text:String(o.text??o.body??o.content??row.payload?.text??'')});
      }
    }
    if(data.length<100)return out;
  }
  throw Error('range');
}