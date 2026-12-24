import {APIConnectionError,APIError} from '@anthropic-ai/sdk';
import {RETRY_CONSENT,REVIEW_CONSENT,revisionOf} from '../../../../src/reports/showInsights';
import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {aiClient} from '../../../../src/ai/spend';
import {prompt,readResponse,reviewRequest,skip} from '../../../../src/coach/showAnalysis';
import {claim,reviewModel,reviewOn,reviewVersion,type Held} from '../../../../src/coach/showReviewStore';
import {longestGap} from '../../../../src/coach/showCall';
import {eligibleCall} from '../../../../src/coach/showEligible';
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
    const got=await eligibleCall(db,agent,{id,booked,index});
    if('error' in got)return reply({error:got.error},502);
    if('skip' in got)return reply(skip(got.skip));
    const {data,event,number,call,lines,covers}=got;
    const gap=longestGap(data.payload,call.seconds);
    const content=prompt(lines,[event.first??'',event.last??'']);
    if(content.length>26000)return reply(skip('long'));

    // Sending a call again takes its own yes, for this call as it stands now.
    const again=body.again?.consent===RETRY_CONSENT&&typeof body.again.retry==='string'?body.again.retry:null;
    const model=reviewModel(),rev=revisionOf(lines),held=await claim(db,agent,{number,ids:call.ids,booked,rev,timed:call.timed},reviewVersion(model),again);
    if('saved' in held)return reply({...held.saved,rev,saved:true,...(held.retry?{retry:held.retry}:{})});
    if('blocked' in held)return held.blocked==='error'?reply({error:'Could not start this review.'},502):reply({...skip(held.blocked),...(held.retry?{retry:held.retry}:{})});
    finish=held.finish;
    if(req.signal.aborted)throw Error('stopped');
    const go=await held.attempt();
    if(go!=='ok'){
      await finish(null);
      if(go==='limit')return reply({error:'Daily AI review limit reached. Continue tomorrow.'},429);
      return go==='error'?reply({error:'Could not start this review.'},502):reply(skip(go==='lost'?'busy':go));
    }
    // One request, never repeated here. Pressing Stop doesn't cut off a request that already left: it is charged either
    // way, so its answer is saved for later. A timeout, a dropped connection or a server error may have been charged, so
    // the call stops there until a person asks for it again. Only a plain "too busy" (429 or 529) counts as not charged.
    let response;
    try{
      response=await aiClient('Coaching',agent).messages.create(reviewRequest(model,content),{timeout:WAIT,maxRetries:0});
    }catch(e){
      const status=e instanceof APIError?e.status:undefined,busy=status===429||status===529;
      if(busy||(status&&status>=400&&status<500&&status!==408))held.refused();
      if(!busy&&!(e instanceof APIConnectionError)&&!(status&&(status>=500||status===408)))throw e;
      await finish(null);
      return reply(skip(busy?'provider':'unanswered'));
    }
    const read=readResponse(response,lines);
    const outcome='reading' in read?{reading:{...read.reading,...(covers==='unmeasured'?{unmeasured:true as const}:{}),...(gap?{gap}:{})}}:read;
    // A paid answer is shown even when saving failed, and the screen says it won't be there later.
    const kept=await finish(outcome);
    return reply({...outcome,rev,...(kept?{}:{unsaved:true})});
  }catch{
    await finish?.(null).catch(()=>false);
    return reply({error:'Review interrupted. Finished calls are still available on this screen.'},502);
  }
}
