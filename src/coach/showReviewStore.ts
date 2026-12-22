// Server side of the AI conversation review: who may use it, that a booking is a Truckers one on a number nobody else
// holds, and that no call is paid for twice. Never imported by the screens.
import { createHash,randomUUID } from 'node:crypto';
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
type Part={key:string;part:string;updated_at:string};
const parts=new Map<string,{stamp:string;value:unknown[]}>();   // saved lists, kept only while their stamp still matches
const scopes=new Map<string,{sig:string;scope:Scope}>();
export const forgetScopes=()=>{parts.clear();scopes.clear()};
const PAGE=1000;
/** Every row the query matches, or null if any page failed or the count doesn't add up. A short read must never look like
 *  "nobody else has this number". */
async function every<T>(page:(from:number,to:number)=>PromiseLike<{data:unknown;error:unknown;count?:number|null}>):Promise<T[]|null>{
  const out:T[]=[];
  for(;;){
    const {data,error,count}=await page(out.length,out.length+PAGE-1);
    if(error||!Array.isArray(data)||count==null)return null;
    out.push(...data as T[]);
    if(out.length>=count)return out.length===count?out:null;
    if(!data.length)return null;
  }
}
/** The shared-number rule the report uses, from what is saved right now. The list of parts and their stamps is read every
 *  time, and only parts that changed are read again. Also covers the rest of the team's POS and Hardcards contacts.
 *  Null means something was missing or unreadable, so nothing may be sent. */
export async function savedScope(db:SupabaseClient,agent:string):Promise<Scope|null>{
  const own='dispatch-agent-'+agent;
  const list=(team?:string)=>every<Part>((from,to)=>{
    const q=db.from('kv').select('key,part,updated_at',{count:'exact'});
    return (team?q.like('key','dispatch-agent-%').like('part',team):q.eq('key',own)).order('key').order('part').range(from,to);
  });
  const [mine,pos,hard]=await Promise.all([list(),list('c:POS%'),list('c:Hardcards%')]);
  if(!mine?.length||!pos||!hard)return null;
  const wanted=mine.filter(p=>/^(?:c:|l:|rest$)/.test(p.part));
  const others=[...pos,...hard].filter(p=>p.key!==own);
  if(!wanted.some(p=>p.part==='rest'))return null;
  const sig=JSON.stringify([...wanted,...others].map(p=>[p.key,p.part,p.updated_at]));
  const hit=scopes.get(agent);
  if(hit?.sig===sig)return hit.scope;
  const id=(p:{key:string;part:string})=>p.key+'\n'+p.part;
  const stale=[...wanted,...others].filter(p=>parts.get(id(p))?.stamp!==p.updated_at);
  const got=new Map<string,{stamp:string;value:unknown[]}>();
  const byKey=new Map<string,Part[]>();
  for(const p of stale)byKey.set(p.key,[...(byKey.get(p.key)??[]),p]);
  for(const [key,ps] of byKey)for(let i=0;i<ps.length;i+=20){
    const {data,error}=await db.from('kv').select('key,part,updated_at,value').eq('key',key).in('part',ps.slice(i,i+20).map(p=>p.part));
    if(error||!data)return null;
    for(const r of data as (Part&{value:unknown})[]){
      const value=r.part==='rest'?(r.value as {order?:unknown[]}|null)?.order??[]:r.value;
      if(!Array.isArray(value))return null;
      got.set(id(r),{stamp:r.updated_at,value});
    }
  }
  // Someone saved between the two reads, or a part went missing: don't guess.
  if(stale.some(p=>got.get(id(p))?.stamp!==p.updated_at))return null;
  if(parts.size>400)parts.clear();
  const read=(p:Part)=>(got.get(id(p))??parts.get(id(p)))?.value;
  const values=[...wanted,...others].map(p=>({p,v:read(p)}));
  if(values.some(x=>!x.v))return forgetScopes(),null;
  for(const [k,v] of got)parts.set(k,v);
  const contacts:Contact[]=[],log:LogEvent[]=[],elsewhere:Contact[]=[],lists=new Set<string>();
  let order:unknown[]=[];
  for(const {p,v} of values){
    if(p.key!==own)elsewhere.push(...v as Contact[]);
    else if(p.part==='rest')order=v!;
    else if(p.part.startsWith('l:'))log.push(...v as LogEvent[]);
    else{contacts.push(...v as Contact[]);lists.add(p.part.slice(2).split('~~')[0])}
  }
  // Every list the account says it has must be here.
  if(order.some(l=>!lists.has(String(l))))return null;
  const scope=numberScope(log,contacts,elsewhere);
  if(scopes.size>4)scopes.clear();
  scopes.set(agent,{sig,scope});
  return scope;
}

export type Outcome={reading:Reading}|{skipped:true;reason:SkipReason};
type Saved={/** revisionOf the lines the turn numbers point into */rev:string;at:number;outcome:Outcome};
type Row={state:'running'|'done'|'failed';/** who holds it: every write must name the token it read */token:string;at:number;
  /** when each request left, answered or not */sent:number[];
  /** a request left and we never learned how it ended, so it may have been charged */open?:true;/** by review version, newest three */results:Record<string,Saved>};
type Budget={token:string;sent:number[]};
const KEY='dispatch-show-ai-calls',BUDGET='dispatch-show-ai-budget',DAY=86_400_000;
/** Longer than the route may run, so a claim is only taken over once its owner can no longer be alive. */
const STALE=180_000;
/** Requests for one call in 24 hours, whatever happened to them, even when someone asks for it again. */
export const PER_CALL=2;
const recent=(xs:number[]|undefined,now:number)=>(xs??[]).filter(t=>now-t<DAY);
export const callKey=(callId:string)=>createHash('sha256').update(callId).digest('hex').slice(0,32);
/** Writes only if the row still carries the token we read (or still doesn't exist). The database decides who wins. */
async function swap(db:SupabaseClient,key:string,part:string,old:string|null,value:Row|Budget,now:number):Promise<'ok'|'lost'|'error'>{
  const updated_at=new Date(now).toISOString();
  if(old==null){
    const {error}=await db.from('kv').insert({key,part,owner:'george',value,updated_at});
    return !error?'ok':(error as {code?:string}).code==='23505'?'lost':'error';
  }
  const {data,error}=await db.from('kv').update({value,updated_at}).eq('key',key).eq('part',part).eq('value->>token',old).select('part');
  return error?'error':data?.length?'ok':'lost';
}
/** Takes one request out of the agent's rolling 24 hours before it is sent. Never given back, even if no answer comes. */
export async function reserve(db:SupabaseClient,agent:string,now=Date.now()):Promise<'ok'|'limit'|'error'>{
  for(let i=0;i<8;i++){
    const got=await db.from('kv').select('value').eq('key',BUDGET).eq('part',agent).maybeSingle();
    if(got.error)return 'error';
    const old=got.data?.value as Budget|undefined,sent=recent(old?.sent,now);
    if(sent.length>=dailyMax())return 'limit';
    const done=await swap(db,BUDGET,agent,old?.token??null,{token:randomUUID(),sent:[...sent,now]},now);
    if(done==='ok')return 'ok';
    if(done==='error')return 'error';
    await new Promise(r=>setTimeout(r,10+Math.random()*40*(i+1)));
  }
  return 'error';
}
export type Held={claimed:true;
  /** Call before every request. Anything but ok means don't send. */attempt:(now?:number)=>Promise<'ok'|'attempts'|'limit'|'lost'|'error'>;
  /** The provider turned the request away without working on it, so it was not charged. */refused:()=>void;
  /** Saves the answer, or marks the try as failed. False when someone else holds the call now or the save failed. */finish:(o:Outcome|null)=>Promise<boolean>};
export type Claim={saved:Outcome}|{blocked:'busy'|'attempts'|'changed'|'older'|'unanswered'|'error'}|Held;
/** Takes one phone call for review, or says why not. The claim is on the call itself, across the whole team, so two
 *  transcript events, a repeated webhook, a second tab or a call that changed agents all meet here. ids = every id the
 *  phone companies gave this call, the main one first.
 *  A call that was already paid for, or may have been, is never sent again unless again is set, which only a person
 *  who was told it can cost again should do. Rows hold turn numbers and behavior names, never what was said, and belong
 *  to the admin so agents can't edit them. */
export async function claim(db:SupabaseClient,agent:string,ids:string[],version:string,rev:string,again=false,now=Date.now()):Promise<Claim>{
  const keys=ids.map(callKey);
  const got=await db.from('kv').select('part,value').eq('key',KEY).in('part',keys);
  if(got.error||!got.data||got.data.length>1)return {blocked:'error'};
  const hit=got.data[0] as {part:string;value:Row}|undefined,part=hit?.part??keys[0],old=hit?.value;
  if(old?.state==='running'&&now-old.at<STALE)return {blocked:'busy'};
  if(!again&&old){
    const saved=old.results[version];
    // Same call, different words: the saved turn numbers point somewhere else now.
    if(saved)return saved.rev===rev?{saved:saved.outcome}:{blocked:'changed'};
    if(old.open)return {blocked:'unanswered'};
    if(Object.keys(old.results).length)return {blocked:'older'};
  }
  if(recent(old?.sent,now).length>=PER_CALL)return {blocked:'attempts'};
  const token=randomUUID();
  let row:Row={state:'running',token,at:now,sent:recent(old?.sent,now),...(old?.open?{open:true}:{}),results:old?.results??{}};
  // Asked for again: an earlier request may still be unanswered, and turning this one away doesn't change that.
  const before=row.open;
  const took=await swap(db,KEY,part,old?.token??null,row,now);
  if(took!=='ok')return {blocked:took==='lost'?'busy':'error'};
  return {claimed:true,
    attempt:async(at=Date.now())=>{
      if(recent(row.sent,at).length>=PER_CALL)return 'attempts';
      const room=await reserve(db,agent,at);
      if(room!=='ok')return room;
      // Written before the request leaves. If this server dies now, the row still says a request may be out there.
      const next:Row={...row,open:true,sent:[...row.sent,at]},wrote=await swap(db,KEY,part,token,next,at);
      if(wrote==='ok')row=next;
      return wrote;
    },
    refused:()=>{const {open:_,...rest}=row;row=before?{...rest,open:true}:rest},
    finish:async outcome=>{
      const at=Date.now(),{open:_,...rest}=row;
      const value:Row=outcome?{...rest,state:'done',results:Object.fromEntries([...Object.entries(row.results).filter(([v])=>v!==version).slice(-2),[version,{rev,at,outcome}]])}
        :{...row,state:'failed'};
      for(let i=0;i<5;i++){
        const wrote=await swap(db,KEY,part,token,value,at);
        if(wrote!=='error')return wrote==='ok';
        await new Promise(r=>setTimeout(r,SAVE_WAIT*2**i));
      }
      console.error('show review: could not save the result');
      return false;
    }};
}
/** Five tries over about three seconds before a paid answer is left unsaved. */
const SAVE_WAIT=process.env.VITEST?1:200;
