import {NextResponse} from 'next/server';
import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {aiClient} from '../../../../src/ai/spend';
import {linesOf,observationTool,prompt,readObservation,system} from '../../../../src/coach/showAnalysis';
export const maxDuration=60;

function reply(value:unknown,status=200){
  return NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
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
    // The browser supplies an event identifier only. Never accept an arbitrary prompt or transcript.
    const {data,error}=await db.from('quo_events').select('id,agent_id,payload').eq('agent_id',agent)
      .eq('type','call.transcript.completed').eq('id',id).maybeSingle();
    if(error)return reply({error:'Could not read this call.'},502);
    if(!data||data.agent_id!==agent)return reply({skipped:true});
    const lines=linesOf(data.payload);
    if(lines.length<4||lines.length>450||!lines.some(l=>l.startsWith('Agent:'))||!lines.some(l=>l.startsWith('Contact:')))return reply({skipped:true});
    const content=prompt(lines);
    if(content.length>24000)return reply({skipped:true});
    const client=aiClient('Coaching',agent);
    const response=await client.messages.create({
      model:process.env.SHOW_PATTERNS_MODEL||'claude-sonnet-5-5',max_tokens:1800,
      system,tools:[observationTool],tool_choice:{type:'tool',name:observationTool.name},
      messages:[{role:'user',content}]
    },{signal:req.signal,timeout:45000,maxRetries:0});
    const block=response.content.find(b=>b.type==='tool_use'&&b.name===observationTool.name);
    if(!block||block.type!=='tool_use'||response.stop_reason==='max_tokens')return reply({error:'Incomplete analysis. Retry the remaining calls.'},502);
    const reading=readObservation(block.input,lines);
    if(!reading)return reply({skipped:true});
    return reply({reading});
  }catch{return reply({error:'Review interrupted. Finished calls are still available on this screen.'},502)}
}
