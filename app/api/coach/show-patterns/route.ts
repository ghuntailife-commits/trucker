import {truckerList} from '../../../../src/reports/showPatterns';
import {digits10} from '../../../../src/contacts/phones';
import {tagKind} from '../../../../src/rules/tags';
import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {aiClient} from '../../../../src/ai/spend';
import {linesOf,observationTool,prompt,readResponse,skip,system} from '../../../../src/coach/showAnalysis';
export const maxDuration=60;

function reply(value:unknown,status=200){
  return Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
}
export async function POST(req:Request){
  try{
    const db=adminDb();
    const me=await whoIsCalling(db,req.headers.get('authorization'));
    if('error' in me)return reply({error:'Sign in again.'},401);
    const body=await req.json().catch(()=>null);
    const agent=body?.agent,id=body?.id;
    if(typeof agent!=='string'||!agent||agent==='all'||(agent!==me.agentId&&me.role!=='admin'))return reply({error:'Access denied.'},403);
    if(typeof id!=='string'||!id||id.length>256)return reply({error:'Invalid call.'},400);
    if(process.env.SHOW_PATTERNS_AI!=='enabled'||!process.env.ANTHROPIC_API_KEY)
      return reply({error:'AI review is off. The standard report still works.'},503);
    // The browser supplies lookup coordinates only. Verify the persisted
    // booking independently. Never send browser-provided text to the model.
    const {booked,index}=body;
    if(!Number.isSafeInteger(index)||index<0||index>2147483647||
       !Number.isSafeInteger(booked)||booked<=0||booked>8640000000000000)return reply(skip('scope'));
    const {data,error}=await db.from('quo_events').select('id,agent_id,payload,at,phone,call_id').eq('agent_id',agent)
      .eq('type','call.transcript.completed').eq('id',id).maybeSingle();
    if(error)return reply({error:'Could not read this call.'},502);
    if(!data||data.agent_id!==agent)return reply(skip('unavailable'));
    const month=new Date(booked).toISOString().slice(0,7);
    const log=await db.from('kv').select('booking:value->'+index)
      .eq('key','dispatch-agent-'+agent).eq('part','l:'+month).maybeSingle();
    if(log.error)return reply({error:'Could not verify the booking.'},502);
    const event=(log.data as unknown as {booking?:import('../../../../src/rules/types').LogEvent}|null)?.booking;
    const number=digits10(data.phone??'');
    if(!event||event.kind!=='Tag'||tagKind(event.tag)!=='scheduled'||!truckerList(event.list)||
       event.at!==booked||number.length!==10||digits10(event.phone)!==number)return reply(skip('scope'));
    const near=(at:string)=>Date.parse(at)>=booked-600000&&Date.parse(at)<=booked+300000;
    if(!near(data.at)){
      if(!data.call_id)return reply(skip('scope'));
      const call=await db.from('quo_events').select('at,phone').eq('agent_id',agent)
        .eq('type','call.completed').eq('call_id',data.call_id).maybeSingle();
      if(call.error)return reply({error:'Could not verify call timing.'},502);
      if(!call.data||!near(call.data.at)||digits10(call.data.phone??'')!==number)return reply(skip('scope'));
    }
    const lines=linesOf(data.payload);
    if(lines.length<4)return reply(skip('short'));
    if(lines.length>450)return reply(skip('long'));
    if(!lines.some(l=>l.startsWith('Agent:'))||!lines.some(l=>l.startsWith('Contact:')))return reply(skip('speakers'));
    const content=prompt(lines);
    if(content.length>24000)return reply(skip('long'));
    const client=aiClient('Coaching',agent);
    const response=await client.messages.create({
      model:process.env.SHOW_PATTERNS_MODEL||'claude-sonnet-5-5',max_tokens:1800,
      system,tools:[observationTool],tool_choice:{type:'auto'},
      messages:[{role:'user',content}]
    },{signal:req.signal,timeout:45000,maxRetries:0});
    return reply(readResponse(response,lines));
  }catch{return reply({error:'Review interrupted. Finished calls are still available on this screen.'},502)}
}
