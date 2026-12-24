// Server side of the AI conversation review: who may use it, that a booking is a Truckers one on a number nobody else
// holds, and that no call is paid for twice. Never imported by the screens.
import { createHash,randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contact,LogEvent } from '../rules/types';
import { numberScope,truckerList } from '../reports/showPatterns';
import { AFTER,BEFORE } from './showCall';
import { digits10 } from '../contacts/phones';
import { LIBRARY_KEY } from '../live/parts';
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
const PAGE=1000,TEAM='dispatch-agent-';
/** "c:POS" and "c:POS~~2/4" are both the POS list. */
const listOf=(part:string)=>part.slice(2).split('~~')[0];
/** Contacts inside an account or inbox saved in one piece. An edit still waiting in an inbox doesn't say which list it is
 *  for, so its numbers stay out until the agent's screen has taken it in. */
function waiting(v:unknown):unknown{
  const b=(v??{}) as {contacts?:unknown;changed?:unknown;patches?:unknown;items?:unknown};
  const {contacts=[],changed=[],patches=[],items=[]}=b;
  if(![contacts,changed,patches,items].every(Array.isArray))return null;
  // items: contacts on their way back to the library, each with the contact inside.
  return [...contacts as Contact[],...(items as {contact?:Contact}[]).flatMap(x=>x?.contact??[]),...changed as Contact[],...(patches as {set?:object}[]).map(p=>({...p.set,list:''}))];
}
/** Every row the query matches, or null if any page failed or the count doesn't add up. A short read must never look like
 *  "nobody else has this number". */
export async function every<T>(page:(from:number,to:number)=>PromiseLike<{data:unknown;error:unknown;count?:number|null}>):Promise<T[]|null>{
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
 *  time, and only parts that changed are read again. Also covers every teammate's contacts outside Truckers lists,
 *  whatever the list is called, policyholders a teammate keeps on a state list, union hardcards in the library, and
 *  contacts waiting in someone's inbox or on their way back to the library.
 *  Null means something was missing or unreadable, so nothing may be sent. */
export async function savedScope(db:SupabaseClient,agent:string):Promise<Scope|null>{
  const own=TEAM+agent;
  const list=(prefix:string,part?:string)=>every<Part>((from,to)=>{
    const q=db.from('kv').select('key,part,updated_at',{count:'exact'}).like('key',prefix+'%');
    return (part?q.like('part',part):q).order('key').order('part').range(from,to);
  });
  // Lists holding at least one contact with these fields. The database looks inside, so other lists needn't be loaded.
  const having=(key:string,field:object)=>every<Part>((from,to)=>db.from('kv').select('key,part,updated_at',{count:'exact'}).like('key',key).like('part','c:%')
    .or('value.cs.'+JSON.stringify(JSON.stringify([field]))).order('key').order('part').range(from,to));
  const [mine,team,whole,inbox,back,policies,cards,orders]=await Promise.all([
    every<Part>((from,to)=>db.from('kv').select('key,part,updated_at',{count:'exact'}).eq('key',own).order('key').order('part').range(from,to)),
    list(TEAM,'c:%'),list(TEAM,'all'),list('dispatch-inbox-'),list('dispatch-libreturn-'),having(TEAM+'%',{pos:{}}),having(LIBRARY_KEY,{hardcard:true}),
    every<{key:string;order:unknown}>((from,to)=>db.from('kv').select('key,order:value->order',{count:'exact'}).like('key',TEAM+'%').eq('part','rest').order('key').range(from,to))]);
  if(!mine?.length||!team||!whole||!inbox||!back||!policies||!cards||!orders)return null;
  const wanted=mine.filter(p=>/^(?:c:|l:|rest$)/.test(p.part));
  if(!wanted.some(p=>p.part==='rest'))return null;
  // Names are compared the way the app reads them, not as the database spells them.
  const theirs=team.filter(p=>p.key!==own&&!truckerList(listOf(p.part)));
  const has=new Set(team.map(p=>p.key+'\n'+listOf(p.part)));
  for(const o of orders){
    if(!Array.isArray(o.order))return null;
    // Every list an account says it has must be here. For teammates only the lists that keep a number out matter.
    if(o.order.some(l=>!(o.key!==own&&truckerList(String(l)))&&!has.has(o.key+'\n'+String(l))))return null;
  }
  if(!orders.some(o=>o.key===own))return null;
  const others=[...theirs,...policies.filter(p=>p.key!==own&&truckerList(listOf(p.part))),...cards,...whole.filter(p=>p.key!==own),...inbox,...back];
  const sig=JSON.stringify([...wanted,...others].map(p=>[p.key,p.part,p.updated_at]));
  const hit=scopes.get(agent);
  if(hit?.sig===sig)return hit.scope;
  const id=(p:{key:string;part:string})=>p.key+'\n'+p.part;
  const stale=[...wanted,...others].filter(p=>p.part!=='rest'&&parts.get(id(p))?.stamp!==p.updated_at);
  const got=new Map<string,{stamp:string;value:unknown[]}>();
  const byKey=new Map<string,Part[]>();
  for(const p of stale)byKey.set(p.key,[...(byKey.get(p.key)??[]),p]);
  for(const [key,ps] of byKey)for(let i=0;i<ps.length;i+=20){
    const {data,error}=await db.from('kv').select('key,part,updated_at,value').eq('key',key).in('part',ps.slice(i,i+20).map(p=>p.part));
    if(error||!data)return null;
    for(const r of data as (Part&{value:unknown})[]){
      // An account or inbox saved in one piece keeps its contacts inside it, or has none yet.
      const value=r.part==='all'?waiting(r.value):r.value;
      if(!Array.isArray(value))return null;
      got.set(id(r),{stamp:r.updated_at,value});
    }
  }
  // Someone saved between the two reads, or a part went missing: don't guess.
  if(stale.some(p=>got.get(id(p))?.stamp!==p.updated_at))return null;
  if(parts.size>400)parts.clear();
  const read=(p:Part)=>(got.get(id(p))??parts.get(id(p)))?.value;
  const values=[...wanted.filter(p=>p.part!=='rest'),...others].map(p=>({p,v:read(p)}));
  if(values.some(x=>!x.v))return forgetScopes(),null;
  for(const [k,v] of got)parts.set(k,v);
  const contacts:Contact[]=[],log:LogEvent[]=[],elsewhere:Contact[]=[];
  for(const {p,v} of values){
    // A library hardcard has no list of its own yet, so it reads as outside Truckers. Other library contacts don't count.
    if(p.key===LIBRARY_KEY)elsewhere.push(...(v as (Contact&{hardcard?:boolean})[]).filter(c=>c.hardcard).map(c=>({...c,list:'Hardcards'})));
    else if(p.key!==own)elsewhere.push(...v as Contact[]);
    else if(p.part.startsWith('l:'))log.push(...v as LogEvent[]);
    else contacts.push(...v as Contact[]);
  }
  const scope=numberScope(log,contacts,elsewhere);
  if(scopes.size>4)scopes.clear();
  scopes.set(agent,{sig,scope});
  return scope;
}
/** Whether this number was ever worked from a list outside Truckers by anyone on the team, however the
 *  number was typed. Covers contacts since deleted or moved, which only the history still shows. Null = couldn't tell. */
export async function workedElsewhere(db:SupabaseClient,agent:string,number:string):Promise<boolean|null>{
  const [a,b,c]=[number.slice(0,3),number.slice(3,6),number.slice(6)];
  const plain=[number,`${a}-${b}-${c}`,`${a}.${b}.${c}`,`${a} ${b} ${c}`,`${a}/${b}/${c}`,`(${a}) ${b}-${c}`,`(${a})${b}-${c}`,`(${a}) ${b} ${c}`,`${a} ${b}-${c}`];
  const forms=['','1','+1','1-','+1 ','1 '].flatMap(p=>plain.map(x=>p+x));
  const log=await db.from('kv').select('part,value',{count:'exact'}).like('key',TEAM+'%').like('part','l:%').neq('key',TEAM+agent)
    .or(forms.map(f=>'value.cs.'+JSON.stringify(JSON.stringify([{phone:f}]))).join(','));
  if(log.error||!log.data||log.count!==log.data.length)return null;
  return (log.data as {value:unknown}[]).some(r=>!Array.isArray(r.value)||(r.value as LogEvent[]).some(e=>digits10(e.phone??'')===number&&!truckerList(e.list)));
}

export type Outcome={reading:Reading}|{skipped:true;reason:SkipReason};
type Saved={/** revisionOf the lines the turn numbers point into */rev:string;at:number;outcome:Outcome};
/** One phone call. */
type Call={/** every id the phone companies gave it, as they become known */ids:string[];/** the bookings it was reviewed for */booked:number[];/** fingerprints of its transcripts */revs:string[];
  state:'running'|'done'|'failed';/** who is working on it */holder:string;at:number;
  /** when each request left, answered or not */sent:number[];
  /** a request left and we never learned how it ended, so it may have been charged */open?:true;/** by review version, newest three */results:Record<string,Saved>};
/** Every reviewed call with one client's number, in one row, so two names for one call can't be claimed side by side. */
type Row={/** changes on every write, and every write must name the one it read */token:string;calls:Call[]};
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
  /** Call right before the request. Anything but ok means don't send. */attempt:(now?:number)=>Promise<'ok'|'attempts'|'limit'|'lost'|'error'>;
  /** The provider turned the request away without working on it, so it was not charged. */refused:()=>void;
  /** Saves the answer, or marks the try as failed. False when someone else holds the call now or the save failed. */finish:(o:Outcome|null)=>Promise<boolean>};
export type Claim={saved:Outcome}|{blocked:'busy'|'attempts'|'changed'|'older'|'unanswered'|'unmatched'|'error'}|Held;
export type Which={/** the client's number, ten digits */number:string;ids:string[];booked:number;rev:string;/** from matchCall: we can trust when it ended */timed:boolean};
/** Two bookings this close can come from one call: a call ends within ten minutes before or five after its booking. */
const ONE_CALL=BEFORE+AFTER;
const add=<T,>(a:T[],...b:T[])=>[...new Set([...a,...b])];
/** Takes one phone call for review, or says why not. Everything known about one client's calls is in one row, so two
 *  transcript events, a repeated webhook, a second tab, a new id for an old call or a call that changed agents all meet
 *  here. It is the same call when any id, the words, or the time say so. When none of them can tell, nothing is sent.
 *  A call that was already paid for, or may have been, is never sent again unless again is set, which only a person
 *  who was told it can cost again should do. Rows hold turn numbers and behavior names, never what was said, and belong
 *  to the admin so agents can't edit them. */
export async function claim(db:SupabaseClient,agent:string,w:Which,version:string,again=false,now=Date.now()):Promise<Claim>{
  const part=callKey(w.number),ids=w.ids.map(callKey),holder=randomUUID();
  const same=(c:Call)=>c.ids.some(x=>ids.includes(x))||c.revs.includes(w.rev)||c.booked.some(b=>Math.abs(b-w.booked)<=ONE_CALL);
  /** Reads the row, changes it, writes it back, and starts over if someone else wrote in between. */
  async function change<T>(f:(calls:Call[])=>{calls:Call[]|null;out:T},at:number):Promise<{out:T}|'error'>{
    for(let i=0;i<8;i++){
      const got=await db.from('kv').select('value').eq('key',KEY).eq('part',part).maybeSingle();
      if(got.error)return 'error';
      const old=got.data?.value as Row|undefined;
      if(old&&(!old.token||!Array.isArray(old.calls)))return 'error';
      const {calls,out}=f(old?.calls??[]);
      if(!calls)return {out};
      const wrote=await swap(db,KEY,part,old?.token??null,{token:randomUUID(),calls},at);
      if(wrote==='ok')return {out};
      if(wrote==='error')return 'error';
      await new Promise(r=>setTimeout(r,5+Math.random()*30*(i+1)));
    }
    return 'error';
  }
  const took=await change<{saved:Outcome}|{blocked:Exclude<Claim,Held|{saved:Outcome}>['blocked']}|{before:boolean}>(calls=>{
    const mine=calls.filter(same),rest=calls.filter(c=>!same(c));
    // Another call with this client was reviewed, and nothing on file says when this one ended: it could be that one.
    if(!mine.length&&rest.length&&!w.timed)return {calls:null,out:{blocked:'unmatched'}};
    // Entries that turn out to be one call become one, keeping everything that was ever sent for any of them.
    const old=mine.length?mine.sort((a,b)=>a.at-b.at).reduce((a,b):Call=>({...a,...b,ids:add(a.ids,...b.ids),booked:add(a.booked,...b.booked),revs:add(a.revs,...b.revs),
      sent:[...a.sent,...b.sent],...(a.open||b.open?{open:true as const}:{}),results:{...a.results,...b.results},
      ...(a.state==='running'&&now-a.at<STALE?{state:a.state,holder:a.holder,at:a.at}:{})})):undefined;
    // Corrected words are written down even when nothing is sent, so the same words under a new id are still this call.
    const known=old&&{...old,ids:add(old.ids,...ids),booked:add(old.booked,w.booked),revs:add(old.revs,w.rev)};
    const stop=(out:{saved:Outcome}|{blocked:'busy'|'attempts'|'changed'|'older'|'unanswered'})=>
      ({calls:mine.length>1||JSON.stringify(known)!==JSON.stringify(old)?[...rest,known!]:null,out});
    if(old?.state==='running'&&now-old.at<STALE)return stop({blocked:'busy'});
    if(!again&&old){
      const saved=old.results[version];
      // Same call, different words: the saved turn numbers point somewhere else now.
      if(saved)return stop(saved.rev===w.rev?{saved:saved.outcome}:{blocked:'changed'});
      if(old.open)return stop({blocked:'unanswered'});
      if(Object.keys(old.results).length)return stop({blocked:'older'});
    }
    if(recent(old?.sent,now).length>=PER_CALL)return stop({blocked:'attempts'});
    const next:Call={ids,booked:[w.booked],results:{},...known,revs:add(known?.revs??[],w.rev),state:'running',holder,at:now,sent:recent(old?.sent,now)};
    return {calls:[...rest,next],out:{before:!!old?.open}};
  },now);
  if(took==='error')return {blocked:'error'};
  if(!('before' in took.out))return took.out;
  // Asked for again: an earlier request may still be unanswered, and turning this one away doesn't change that.
  const {before}=took.out;
  let open=before;
  const mineNow=(f:(c:Call)=>Call|'attempts')=>(calls:Call[]):{calls:Call[]|null;out:'ok'|'lost'|'attempts'}=>{
    const c=calls.find(c=>c.holder===holder);
    if(!c)return {calls:null,out:'lost'};
    const next=f(c);
    return next==='attempts'?{calls:null,out:next}:{calls:calls.map(x=>x===c?next:x),out:'ok'};
  };
  return {claimed:true,
    attempt:async(at=Date.now())=>{
      const room=await reserve(db,agent,at);
      if(room!=='ok')return room;
      // Written before the request leaves. If this server dies now, the row still says a request may be out there.
      const wrote=await change(mineNow(c=>recent(c.sent,at).length>=PER_CALL?'attempts':{...c,open:true,sent:[...c.sent,at]}),at);
      if(wrote==='error')return 'error';
      if(wrote.out==='ok')open=true;
      return wrote.out;
    },
    refused:()=>{open=before},
    finish:async outcome=>{
      const at=Date.now();
      for(let i=0;i<5;i++){
        const wrote=await change(mineNow(({open:_,...c})=>outcome
          ?{...c,state:'done',results:Object.fromEntries([...Object.entries(c.results).filter(([v])=>v!==version).slice(-2),[version,{rev:w.rev,at,outcome}]])}
          :{...c,state:'failed',...(open?{open:true as const}:{})}),at);
        if(wrote!=='error')return wrote.out==='ok';
        await new Promise(r=>setTimeout(r,SAVE_WAIT*2**i));
      }
      console.error('show review: could not save the result');
      return false;
    }};
}
/** Five tries over about three seconds before a paid answer is left unsaved. */
const SAVE_WAIT=process.env.VITEST?1:200;
