// Server side of the AI conversation review: who may use it, that a booking is a Truckers one on a number nobody else
// holds, and that no call is paid for twice. Never imported by the screens.
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contact,LogEvent } from '../rules/types';
import { numberScope } from '../reports/showPatterns';
import type { Reading,SkipReason } from '../reports/showInsights';
import { observationTool,system } from './showAnalysis';

/** On only when the switch is on, a key exists, and this agent is named in SHOW_PATTERNS_AGENTS ("george" or
 *  "george,austin"). No list, or an empty one, means nobody. The calls' owner must be named, whoever is looking. */
export function reviewOn(agent:string,env:Record<string,string|undefined>=process.env){
  if(env.SHOW_PATTERNS_AI!=='enabled'||!env.ANTHROPIC_API_KEY)return false;
  return (env.SHOW_PATTERNS_AGENTS??'').split(',').map(x=>x.trim()).filter(Boolean).includes(agent);
}
export const reviewModel=()=>process.env.SHOW_PATTERNS_MODEL||'claude-sonnet-5-5';
export function dailyMax(){
  const n=Number(process.env.SHOW_PATTERNS_DAILY_MAX);
  return Number.isInteger(n)&&n>0?n:100;
}
/** Changes whenever the instructions, tool or model do, so an old answer is never passed off as a new one. */
export const reviewVersion=(model:string)=>createHash('sha256').update(JSON.stringify([model,system,observationTool])).digest('hex').slice(0,12);

type Scope=ReturnType<typeof numberScope>;
const scopes=new Map<string,{at:number;scope:Scope}>();
export const forgetScopes=()=>scopes.clear();
/** The same shared-number rule the report uses, from the saved records rather than from the browser. */
export async function savedScope(db:SupabaseClient,agent:string,now=Date.now()):Promise<Scope|null>{
  const hit=scopes.get(agent);
  if(hit&&now-hit.at<120_000)return hit.scope;
  const {data,error}=await db.from('kv').select('part,value').eq('key','dispatch-agent-'+agent);
  if(error||!data?.length)return null;
  const contacts:Contact[]=[],log:LogEvent[]=[];
  for(const r of data as {part:string;value:unknown}[]){
    if(!Array.isArray(r.value))continue;
    if(r.part.startsWith('c:'))for(const c of r.value)contacts.push(c as Contact);
    else if(r.part.startsWith('l:'))for(const e of r.value)log.push(e as LogEvent);
  }
  if(!contacts.length&&!log.length)return null;
  const scope=numberScope(log,contacts);
  if(scopes.size>4)scopes.clear();
  scopes.set(agent,{at:now,scope});
  return scope;
}

export type Outcome={reading:Reading}|{skipped:true;reason:SkipReason};
type Row={state:'running'|'done'|'failed';tries:number;at:number;outcome?:Outcome};
const KEY='dispatch-show-ai-',DAY=86_400_000,STALE=180_000;
const stamp=(now:number)=>new Date(now).toISOString();
export type Claim={saved:Outcome}|{blocked:'busy'|'attempts'|'limit'|'error'}|{claimed:true;finish:(o:Outcome|null)=>Promise<void>};
/** Takes one call for review, or says why not. A finished call comes back from here for free. Saved rows hold turn
 *  numbers and behavior names only, never what was said, and belong to the admin so agents can't edit them. */
export async function claim(db:SupabaseClient,agent:string,id:string,version:string,now=Date.now()):Promise<Claim>{
  const key=KEY+agent,part=id+':'+version;
  const got=await db.from('kv').select('value,updated_at').eq('key',key).eq('part',part).maybeSingle();
  if(got.error)return {blocked:'error'};
  const old=got.data?.value as Row|undefined,fresh=old&&now-old.at<DAY;
  if(old?.state==='done'&&old.outcome&&('reading' in old.outcome||fresh))return {saved:old.outcome};
  if(old?.state==='running'&&now-old.at<STALE)return {blocked:'busy'};
  if(old&&fresh&&old.tries>=2)return {blocked:'attempts'};
  const used=await db.from('kv').select('part',{count:'exact',head:true}).eq('key',key).gte('updated_at',stamp(now-DAY));
  if(used.error||used.count==null)return {blocked:'error'};
  if(used.count>=dailyMax())return {blocked:'limit'};
  const row:Row={state:'running',tries:fresh?old.tries+1:1,at:now};
  // Two tabs can arrive together. Only one insert, or one update from the version just read, can win.
  if(!got.data){
    const {error}=await db.from('kv').insert({key,part,owner:'george',value:row,updated_at:stamp(now)});
    if(error)return {blocked:'busy'};
  }else{
    const {data,error}=await db.from('kv').update({value:row,updated_at:stamp(now)}).eq('key',key).eq('part',part).eq('updated_at',got.data.updated_at).select('part');
    if(error||!data?.length)return {blocked:'busy'};
  }
  return {claimed:true,finish:async outcome=>{
    const value:Row=outcome?{...row,state:'done',outcome}:{...row,state:'failed'};
    for(let i=0;i<2;i++){
      const {error}=await db.from('kv').update({value}).eq('key',key).eq('part',part);
      if(!error)return;
    }
    console.error('show review: could not save the result');
  }};
}
