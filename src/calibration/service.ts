// AI Calibration, the part that decides what may be seen and saved. The live site and the made-up demo both run this, over
// different storage. The rule that matters most: in a blind batch nothing the AI said leaves here until the answers are locked.
import { z } from 'zod';
import { cues,type Cue } from '../reports/showInsights';
import { WHY,tally,type Answer,type Mode,type Pair,type Prediction,type Tally,type Why } from './score';

/** The six George approved on 2026-12-23. */
export const FOCUS:Cue[]=['agree','repeat','confirm','ask','promise','recap'];
export const MOST=50,NOTE_DAYS=365;
export type Answers=Partial<Record<Cue,Prediction>>;
export type Source={id:string;booked:number;index:number};
export type Predicted={id:string;call:string;/** fingerprint of the client's number, so one person is judged once */household:string;source:Source;rev:string;version:string;answers:Answers;at:number};
export type Batch={id:string;mode:Mode;behaviors:Cue[];at:number};
export type Placed={batch:string;call:string;household:string;prediction:string;place:number};
export type Review={batch:string;call:string;behavior:Cue;definition:string;answer:Answer;turns:number[];first:boolean;why?:Why;at:number};
export type Note={batch:string;call:string;behavior:Cue;note:string;at:number};
type New<T>=Omit<T,'id'|'at'>;
export type Saved={predictions:Predicted[];batches:Batch[];calls:Placed[];reviews:Review[];notes:Note[]};
/** Every write either happens whole or not at all. 'taken' means someone got there first. Reads throw if anything is missing. */
export type Store={
  all():Promise<Saved>;
  addBatch(b:New<Batch>,calls:{call:string;household:string;prediction:string}[]):Promise<string|'taken'>;
  addReviews(rows:New<Review>[]):Promise<'ok'|'taken'>;
  addNote(n:New<Note>):Promise<void>;
  /** Takes a call out of a batch, with anything judged on it. */drop(batch:string,call:string):Promise<void>;
  /** Forgets one person's calls everywhere, or everything. */forget(household:string|null):Promise<void>;
};
export type Line={agent:boolean;text:string;at:number|null};
export type Loaded={lines:Line[];rev:string;day:number;secs:number|null;/** hours between the booking and the appointment aren't shown: they hint at the outcome */audio?:string;gaps?:true};
export type Load=(s:Source)=>Promise<Loaded|{gone:string}>;

export type HomeCall={call:string;name:string;done:boolean};
export type Home={waiting:number;batches:{id:string;mode:Mode;behaviors:Cue[];at:number;calls:HomeCall[]}[];scores:{behavior:Cue;blind:Tally;assisted:Tally}[];/** left out because the wording of the behavior changed */stale:number;today:number};
export type Mine={answer:Answer;turns:number[]};
export type Later=Mine&{why?:Why;at:number};
export type Opened={call:string;name:string;mode:Mode;behaviors:Cue[];lines:Line[];rev:string;day:number;secs:number|null;audio?:string;gaps?:true;locked:boolean;
  /** only once the server says it may be seen */ai?:Answers;mine?:Partial<Record<Cue,Mine>>;later?:Partial<Record<Cue,Later>>;notes?:Partial<Record<Cue,string>>};

const hash=(s:string)=>{let a=2166136261,b=5381;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i)}return (a>>>0).toString(36)+(b>>>0).toString(36)};
export const definitionOf=(k:Cue)=>{const c=cues.find(x=>x[0]===k)!;return hash(c[2]+'\n'+c[3])};
/** Notes are for why the AI slipped. Anything shaped like a phone number, email, date of birth or account number comes out. */
export const cleanNote=(s:string)=>s.replace(/\S+@\S+/g,'[removed]').replace(/\(?\+?\d(?:[\s().\/-]*\d){5,}/g,'[removed]').replace(/\s+/g,' ').trim().slice(0,300);

const cue=z.enum(FOCUS as [Cue,...Cue[]]),answer=z.enum(['yes','no','unsure','insufficient','na']),turns=z.array(z.number().int().min(1).max(450)).max(4);
const id=z.string().min(1).max(64),one={batch:id,call:id};
export const Action=z.discriminatedUnion('action',[
  z.object({action:z.literal('home')}).strict(),
  z.object({action:z.literal('start'),mode:z.enum(['blind','assisted']),size:z.number().int().min(1).max(MOST),behaviors:z.array(cue).min(1).max(FOCUS.length)}).strict(),
  z.object({action:z.literal('open'),...one}).strict(),
  z.object({action:z.literal('lock'),...one,rev:z.string().max(64),answers:z.array(z.object({behavior:cue,answer,turns}).strict()).min(1).max(FOCUS.length)}).strict(),
  z.object({action:z.literal('later'),...one,rev:z.string().max(64),behavior:cue,answer,turns,why:z.enum(WHY).nullish()}).strict(),
  z.object({action:z.literal('note'),...one,behavior:cue,note:z.string().min(1).max(1000)}).strict(),
  z.object({action:z.literal('drop'),...one}).strict(),
  z.object({action:z.literal('forget'),call:id}).strict(),
  z.object({action:z.literal('forgetAll'),confirm:z.literal('DELETE')}).strict()
]);
export type Action=z.infer<typeof Action>;
/** A plain reason the person can act on. Anything else that goes wrong stays on the server. */
export class Refused extends Error{constructor(message:string,readonly status:400|404|409=409){super(message)}}

const same=<T,>(a:T[],b:T[])=>a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const DAY=86_400_000;
/** Who can still be reviewed: one call each, for people in no batch yet. Once someone has been in a batch, blind or not,
 *  none of their calls come up again, because a second call from the same person isn't a fresh look. */
export const waiting=(s:Saved,random:()=>number=Math.random)=>{
  const used=new Set(s.calls.map(c=>c.household)),newest=new Map<string,Predicted>();
  for(const p of s.predictions)if(!used.has(p.household)&&FOCUS.every(k=>p.answers[k])&&(newest.get(p.call)?.at??-1)<p.at)newest.set(p.call,p);
  const homes=new Map<string,Predicted[]>();
  for(const p of newest.values())homes.set(p.household,[...(homes.get(p.household)??[]),p]);
  return [...homes.values()].map(ps=>ps[Math.floor(random()*ps.length)]);
};
function shuffle<T>(xs:T[],random:()=>number){const a=[...xs];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

export async function calibrate(store:Store,load:Load,a:Action,o:{now?:number;random?:()=>number;/** start of today where the person is */today?:number}={}):Promise<unknown>{
  const now=o.now??Date.now();
  if(a.action==='forgetAll'){await store.forget(null);return {ok:true}}
  const s=await store.all();
  if(a.action==='forget'){
    // All of that person's calls, or another one of theirs could come up as if it were new.
    const home=s.predictions.find(p=>p.call===a.call)?.household;
    if(home)await store.forget(home);
    return {ok:true};
  }
  if(a.action==='home')return home(s,o.today??now-now%DAY);
  if(a.action==='start'){
    const chosen=shuffle(waiting(s,o.random),o.random??Math.random).slice(0,a.size);
    if(!chosen.length)throw new Refused('No calls are waiting for a review.');
    const made=await store.addBatch({mode:a.mode,behaviors:FOCUS.filter(k=>a.behaviors.includes(k))},chosen.map(p=>({call:p.call,household:p.household,prediction:p.id})));
    if(made==='taken')throw new Refused('Another batch just took some of these calls. Try again.');
    return {batch:made};
  }
  const batch=s.batches.find(b=>b.id===a.batch),spot=s.calls.find(c=>c.batch===a.batch&&c.call===a.call),pred=s.predictions.find(p=>p.id===spot?.prediction);
  if(!batch||!spot||!pred)throw new Refused('This call isn’t in your batch any more.',404);
  const mine=s.reviews.filter(r=>r.batch===batch.id&&r.call===spot.call),first=mine.filter(r=>r.first),locked=first.length>0;
  const about={batch:batch.id,call:spot.call};
  if(a.action==='drop'){
    if(locked)throw new Refused('You already judged this call. Delete it instead.');
    const now=await load(pred.source);
    if(!('gone' in now)&&now.rev===pred.rev)throw new Refused('This call can still be judged. Finish it, or delete it.');
    // The AI's answer may have been seen already, so this one can't go back in the pile for a blind review.
    if(batch.mode==='assisted')await store.forget(spot.household);else await store.drop(batch.id,spot.call);
    return {ok:true};
  }
  if(a.action==='note'){
    if(!locked||!batch.behaviors.includes(a.behavior))throw new Refused('Lock your answers first.');
    const note=cleanNote(a.note);
    if(!note)throw new Refused('Write a note first.',400);
    await store.addNote({...about,behavior:a.behavior,note});return {note};
  }
  // Checked again every time a call is opened or judged: contacts move, and transcripts change.
  const got=await load(pred.source);
  if('gone' in got)throw new Refused('This call can’t be reviewed any more. '+got.gone+'.',404);
  if(got.rev!==pred.rev)throw new Refused('The transcript changed since the AI read it, so its line numbers no longer fit.',404);
  const row=(b:Cue,x:Mine)=>{
    if(x.answer!=='yes'&&x.turns.length)throw new Refused('Only “It happened” can have lines.',400);
    if(x.turns.some(t=>t>got.lines.length)||new Set(x.turns).size!==x.turns.length)throw new Refused('Those lines aren’t in this call.',400);
    return {...about,behavior:b,definition:definitionOf(b),answer:x.answer,turns:[...x.turns].sort((p,q)=>p-q)};
  };
  if(a.action==='lock'){
    if(a.rev!==got.rev)throw new Refused('The transcript changed. Open this call again.');
    if(!same(a.answers.map(x=>x.behavior),batch.behaviors))throw new Refused('Answer every behavior first.',400);
    const done=await store.addReviews(a.answers.map(x=>({...row(x.behavior,x),first:true})));
    if(done==='taken')throw new Refused('These answers were already locked.');
    return view(a.answers.map(x=>({...row(x.behavior,x),first:true,at:now})),true);
  }
  if(a.action==='later'){
    if(!locked||!batch.behaviors.includes(a.behavior))throw new Refused('Lock your answers first.');
    if(a.rev!==got.rev)throw new Refused('The transcript changed. Open this call again.');
    const next={...row(a.behavior,a),first:false,...(a.why?{why:a.why}:{})};
    await store.addReviews([next]);
    return view([...mine,{...next,at:now}],true);
  }
  return view(mine,locked);
  function view(rows:Review[],locked:boolean):Opened{
    const {rev,...call}=got as Loaded,all={...about,name:nameOf(spot!),mode:batch!.mode,behaviors:batch!.behaviors,...call,rev,locked};
    const {batch:_,...out}=all;
    if(!locked&&batch!.mode==='blind')return out;
    const ai=Object.fromEntries(batch!.behaviors.map(k=>[k,pred!.answers[k]])) as Answers;
    if(!locked)return {...out,ai};
    const first=rows.filter(r=>r.first),later=rows.filter(r=>!r.first).sort((x,y)=>x.at-y.at),notes=s.notes.filter(n=>n.batch===batch!.id&&n.call===spot!.call&&now-n.at<NOTE_DAYS*DAY).sort((x,y)=>x.at-y.at);
    return {...out,ai,mine:Object.fromEntries(first.map(r=>[r.behavior,{answer:r.answer,turns:r.turns}])),
      later:Object.fromEntries(later.map(r=>[r.behavior,{answer:r.answer,turns:r.turns,at:r.at,...(r.why?{why:r.why}:{})}])),notes:Object.fromEntries(notes.map(n=>[n.behavior,n.note]))};
  }
}
const nameOf=(c:Placed)=>'Call '+(c.place+1);
function home(s:Saved,today:number):Home{
  const first=s.reviews.filter(r=>r.first),done=new Set(first.map(r=>r.batch+r.call)),preds=new Map(s.predictions.map(p=>[p.id,p])),mode=new Map(s.batches.map(b=>[b.id,b.mode]));
  const spot=new Map(s.calls.map(c=>[c.batch+c.call,c]));
  let stale=0;
  const pairs:Record<Mode,Map<Cue,Pair[]>>={blind:new Map(),assisted:new Map()};
  // Only locked first answers are ever scored, against the answers the AI had given by then.
  for(const r of first){
    if(r.definition!==definitionOf(r.behavior)){stale++;continue}
    const ai=preds.get(spot.get(r.batch+r.call)?.prediction??'')?.answers[r.behavior],m=mode.get(r.batch);
    if(ai&&m)pairs[m].set(r.behavior,[...(pairs[m].get(r.behavior)??[]),{mine:r,ai}]);
  }
  return {waiting:waiting(s).length,stale,today:new Set(first.filter(r=>r.at>=today).map(r=>r.batch+r.call)).size,
    scores:FOCUS.map(k=>({behavior:k,blind:tally(pairs.blind.get(k)??[]),assisted:tally(pairs.assisted.get(k)??[])})),
    batches:[...s.batches].sort((a,b)=>b.at-a.at).map(b=>({...b,calls:s.calls.filter(c=>c.batch===b.id).sort((x,y)=>x.place-y.place).map(c=>({call:c.call,name:nameOf(c),done:done.has(b.id+c.call)}))})).filter(b=>b.calls.length)};
}
