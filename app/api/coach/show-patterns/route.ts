import {APIConnectionError,APIError} from '@anthropic-ai/sdk';
import {truckerList} from '../../../../src/reports/showPatterns';
import {REVIEW_CONSENT,revisionOf} from '../../../../src/reports/showInsights';
import {digits10} from '../../../../src/contacts/phones';
import {tagKind} from '../../../../src/rules/tags';
import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {aiClient} from '../../../../src/ai/spend';
import {linesOf,observationTool,prompt,readResponse,skip,speakerProblem,system} from '../../../../src/coach/showAnalysis';
import {claim,reviewModel,reviewOn,reviewVersion,savedScope,type Held} from '../../../../src/coach/showReviewStore';
import {AFTER,BEFORE,coverage,matchCall,type CallRow} from '../../../../src/coach/showCall';
import type {LogEvent} from '../../../../src/rules/types';
// One long wait for an answer, plus the lookups.
export const maxDuration=120;
const WAIT=80_000;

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
  let finish:Held['finish']|undefined;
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
    const eligible=async()=>{
      // A list saved between the two reads makes the first look inconclusive. Look once more, then give up.
      const scope=await savedScope(db,agent)??await savedScope(db,agent);
      return scope&&(scope.excludedContacts.has(event.contactId)||!scope.unique(number)?'scope' as const:scope.holds(event.contactId,number)?'ok' as const:'moved' as const);
    };
    const may=await eligible();
    if(!may)return reply({error:'Could not verify who has this number.'},502);
    if(may!=='ok')return reply(skip(may));
    const calls=()=>db.from('quo_events').select('id,call_id,at,phone,payload').eq('agent_id',agent).eq('type','call.completed');
    const around=await calls().gte('at',new Date(booked-BEFORE).toISOString()).lte('at',new Date(booked+AFTER).toISOString()).limit(1000);
    const own=data.call_id?await calls().eq('call_id',data.call_id).limit(1000):{data:[],error:null};
    if(around.error||own.error||(around.data?.length??1000)>=1000)return reply({error:'Could not verify call timing.'},502);
    const call=matchCall(data,[...new Map([...around.data??[],...own.data??[]].map(r=>[r.id,r as CallRow])).values()],number,booked);
    if(!call)return reply(skip('unmatched'));
    const lines=linesOf(data.payload);
    if(lines.length<4)return reply(skip('short'));
    if(lines.length>450)return reply(skip('long'));
    if(speakerProblem(data.payload,lines,number))return reply(skip('speakers'));
    const covers=coverage(data.payload,lines,call.seconds);
    if(covers==='incomplete')return reply(skip('incomplete'));
    if(covers==='unclear')return reply(skip('coverage'));
    const content=prompt(lines,[event.first??'',event.last??'']);
    if(content.length>26000)return reply(skip('long'));

    const model=reviewModel(),rev=revisionOf(lines),held=await claim(db,agent,call.ids,reviewVersion(model),rev,body.again===true);
    if('saved' in held)return reply({...held.saved,rev,saved:true});
    if('blocked' in held)return held.blocked==='error'?reply({error:'Could not start this review.'},502):reply(skip(held.blocked));
    finish=held.finish;
    const until=Date.now()+WAIT+5000,client=aiClient('Coaching',agent);
    const ask=()=>client.messages.create({
      model,max_tokens:2600,
      system:[{type:'text',text:system,cache_control:{type:'ephemeral'}}],tools:[observationTool],tool_choice:{type:'auto'},
      messages:[{role:'user',content}]
    },{timeout:Math.min(WAIT,until-Date.now()),maxRetries:0});
    // Pressing Stop doesn't cut off a request that already left: it is charged either way, so its answer is saved for later.
    // Sent again only when the provider said it was too busy to take it, which isn't charged. A timeout, a dropped
    // connection or a server error may have been charged, so the call stops there until a person asks for it again.
    let response:Awaited<ReturnType<typeof ask>>|undefined;
    for(let tries=0;!response;tries++){
      if(tries&&(until-Date.now()<30_000||await eligible()!=='ok')){await finish(null);return reply(skip('provider'))}
      if(req.signal.aborted)throw Error('stopped');
      const go=await held.attempt();
      if(go!=='ok'){
        await finish(null);
        if(tries)return reply(skip('provider'));
        if(go==='limit')return reply({error:'Daily AI review limit reached. Continue tomorrow.'},429);
        return go==='error'?reply({error:'Could not start this review.'},502):reply(skip(go==='lost'?'busy':go));
      }
      try{response=await ask()}
      catch(e){
        const status=e instanceof APIError?e.status:undefined,busy=status===429||status===503||status===529;
        if(busy||(status&&status>=400&&status<500&&status!==408))held.refused();
        if(busy)continue;
        if(!(e instanceof APIConnectionError)&&!(status&&(status>=500||status===408)))throw e;
        await finish(null);
        return reply(skip('unanswered'));
      }
    }
    const read=readResponse(response,lines);
    const outcome='reading' in read&&covers==='unmeasured'?{reading:{...read.reading,unmeasured:true as const}}:read;
    await finish(outcome);
    return reply({...outcome,rev});
  }catch{
    await finish?.(null).catch(()=>false);
    return reply({error:'Review interrupted. Finished calls are still available on this screen.'},502);
  }
}
