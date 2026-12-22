import {APIConnectionError,APIError,APIUserAbortError} from '@anthropic-ai/sdk';
import {truckerList} from '../../../../src/reports/showPatterns';
import {REVIEW_CONSENT} from '../../../../src/reports/showInsights';
import {digits10} from '../../../../src/contacts/phones';
import {tagKind} from '../../../../src/rules/tags';
import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {aiClient} from '../../../../src/ai/spend';
import {linesOf,looksIncomplete,observationTool,prompt,readResponse,skip,speakerProblem,system} from '../../../../src/coach/showAnalysis';
import {claim,reviewModel,reviewOn,reviewVersion,savedScope} from '../../../../src/coach/showReviewStore';
import type {LogEvent} from '../../../../src/rules/types';
// Two attempts of 45 seconds, plus the lookups.
export const maxDuration=120;

function reply(value:unknown,status=200){
  return Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
}
const mayRead=(me:{agentId:string;role:string},agent:unknown):agent is string=>
  typeof agent==='string'&&!!agent&&agent!=='all'&&(agent===me.agentId||me.role==='admin');

/** Whether the screen should offer the review for this agent. Reads nothing about any call. */
export async function GET(req:Request){
  try{
    const me=await whoIsCalling(adminDb(),req.headers.get('authorization'));
    if('error' in me)return reply({error:'Sign in again.'},401);
    const agent=new URL(req.url).searchParams.get('agent');
    if(!mayRead(me,agent))return reply({error:'Access denied.'},403);
    return reply({on:reviewOn(agent)});
  }catch{return reply({on:false})}
}

export async function POST(req:Request){
  let finish:((o:Parameters<Extract<Awaited<ReturnType<typeof claim>>,{claimed:true}>['finish']>[0])=>Promise<void>)|undefined;
  try{
    const db=adminDb();
    const me=await whoIsCalling(db,req.headers.get('authorization'));
    if('error' in me)return reply({error:'Sign in again.'},401);
    const body=await req.json().catch(()=>null);
    const agent=body?.agent,id=body?.id;
    if(!mayRead(me,agent))return reply({error:'Access denied.'},403);
    if(typeof id!=='string'||!id||id.length>256)return reply({error:'Invalid call.'},400);
    if(!reviewOn(agent))return reply({error:'AI review is off. The standard report still works.'},503);
    if(body.consent!==REVIEW_CONSENT)return reply({error:'Agree to the AI review first.'},400);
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
    const event=(log.data as unknown as {booking?:LogEvent}|null)?.booking;
    const number=digits10(data.phone??'');
    if(!event||event.kind!=='Tag'||tagKind(event.tag)!=='scheduled'||!truckerList(event.list)||
       event.at!==booked||number.length!==10||digits10(event.phone)!==number)return reply(skip('scope'));
    const scope=await savedScope(db,agent);
    if(!scope)return reply({error:'Could not verify the booking.'},502);
    if(scope.excludedContacts.has(event.contactId)||!scope.unique(number))return reply(skip('scope'));
    // A transcript can arrive long after the call. Then the call itself has to line up with the booking.
    const near=(at:string)=>Date.parse(at)>=booked-600000&&Date.parse(at)<=booked+300000;
    let seconds:number|undefined;
    if(data.call_id){
      const call=await db.from('quo_events').select('at,phone,payload').eq('agent_id',agent)
        .eq('type','call.completed').eq('call_id',data.call_id).maybeSingle();
      if(call.error)return reply({error:'Could not verify call timing.'},502);
      if(call.data&&digits10(call.data.phone??'')!==number)return reply(skip('scope'));
      if(!near(data.at)&&(!call.data||!near(call.data.at)))return reply(skip('scope'));
      const o=call.data?.payload?.data?.resource??call.data?.payload?.data?.object;
      const s=Number(o?.duration??(Date.parse(o?.completedAt)-Date.parse(o?.answeredAt))/1000);
      if(Number.isFinite(s)&&s>0)seconds=s;
    }else if(!near(data.at))return reply(skip('scope'));
    const lines=linesOf(data.payload);
    if(lines.length<4)return reply(skip('short'));
    if(lines.length>450)return reply(skip('long'));
    if(speakerProblem(data.payload,lines,number))return reply(skip('speakers'));
    if(looksIncomplete(lines,seconds))return reply(skip('incomplete'));
    const content=prompt(lines,[event.first??'',event.last??'']);
    if(content.length>26000)return reply(skip('long'));

    const model=reviewModel(),held=await claim(db,agent,id,reviewVersion(model));
    if('saved' in held){
      // The stored transcript changed since: its turn numbers no longer point at the same words.
      if('reading' in held.saved&&held.saved.reading.turns!==lines.length)return reply(skip('incomplete'));
      return reply({...held.saved,saved:true});
    }
    if('blocked' in held){
      if(held.blocked==='limit')return reply({error:'Daily AI review limit reached. Continue tomorrow.'},429);
      if(held.blocked==='error')return reply({error:'Could not start this review.'},502);
      return reply(skip(held.blocked));
    }
    finish=held.finish;
    const client=aiClient('Coaching',agent);
    const ask=()=>client.messages.create({
      model,max_tokens:2600,
      system:[{type:'text',text:system,cache_control:{type:'ephemeral'}}],tools:[observationTool],tool_choice:{type:'auto'},
      messages:[{role:'user',content}]
    },{signal:req.signal,timeout:45000,maxRetries:0});
    // One more try, and only when no answer came back. An answer we can't use is never asked for again.
    let response:Awaited<ReturnType<typeof ask>>|undefined;
    for(let tries=0;!response;tries++){
      try{response=await ask()}
      catch(e){
        const lost=e instanceof APIConnectionError&&!(e instanceof APIUserAbortError);
        const busy=e instanceof APIError&&(e.status===408||e.status===429||(e.status??0)>=500);
        if(req.signal.aborted||(!lost&&!busy))throw e;
        if(tries){await finish(null);return reply(skip(lost?'timeout':'provider'))}
      }
    }
    const outcome=readResponse(response,lines);
    await finish(outcome);
    return reply(outcome);
  }catch{
    await finish?.(null).catch(()=>{});
    return reply({error:'Review interrupted. Finished calls are still available on this screen.'},502);
  }
}
