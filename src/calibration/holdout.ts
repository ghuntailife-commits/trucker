// The official check: the only reviews a behavior's standing may rest on. Pure, no transcripts, no network.
// Practice can teach us how to change the AI, so it can't also prove the change worked. An official check uses people
// nobody has looked at, picked at random, judged blind, and it is scored once, when every answer is locked.
import type { Cue } from '../reports/showInsights';
import type { Answer,Mode } from './score';

export type Waiting={call:string;household:string};
/** Set before the first review and never changed. version is the AI being checked. */
export type Holdout={version:string;behaviors:Cue[];calls:Waiting[];at:number};
/** One locked first answer. shown is when the AI's answer was first sent to the screen, if it has been. */
export type Locked={call:string;behavior:Cue;answer:Answer;turns:number[];mode:Mode;at:number;shown?:number};
export type Official={state:'open';locked:number;of:number}|{state:'void';why:string}|{state:'complete';rows:Locked[]};

/** Picks people at random, one call each, leaving out everyone in seen: anyone reviewed before in any batch, blind or not, and
 *  anyone whose call was used while the AI's instructions or rules were being written. Null = not enough people left. */
export function drawHoldout(pool:Waiting[],seen:Iterable<string>,size:number,random:()=>number=Math.random):Waiting[]|null{
  const out=new Set(seen),homes=new Map<string,Waiting[]>();
  for(const c of pool)if(!out.has(c.household))homes.set(c.household,[...(homes.get(c.household)??[]),c]);
  const all=[...homes.values()];
  if(size<1||all.length<size)return null;
  for(let i=all.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
  return all.slice(0,size).map(cs=>cs[Math.floor(random()*cs.length)]);
}
/** Whether a holdout may be scored yet, or at all. Until the last answer is locked there is no score, so nobody can stop
 *  early on a good run. Anything that breaks the blind voids the whole check. seen is who had been seen before it was set. */
export function officialCheck(h:Holdout,version:string,rows:Locked[],seen:Iterable<string>):Official{
  const before=new Set(seen),ids=new Set(h.calls.map(c=>c.call)),homes=new Set(h.calls.map(c=>c.household)),wants=new Set(h.behaviors);
  if(h.version!==version)return {state:'void',why:'It checked a different version of the AI.'};
  if(!h.calls.length||!wants.size)return {state:'void',why:'It has no calls.'};
  if(homes.size!==h.calls.length||ids.size!==h.calls.length)return {state:'void',why:'Someone is in it twice.'};
  if([...homes].some(x=>before.has(x)))return {state:'void',why:'It includes someone who had already been reviewed.'};
  const mine=rows.filter(r=>ids.has(r.call)&&wants.has(r.behavior)),first=new Map<string,Locked>();
  for(const r of mine){
    const k=r.call+' '+r.behavior;
    if(first.has(k))return {state:'void',why:'A call was judged twice.'};
    if(r.mode!=='blind'||(r.shown!=null&&r.shown<r.at))return {state:'void',why:'The AI’s answer was seen before yours was locked.'};
    if(r.at<h.at)return {state:'void',why:'A call was judged before the check was set.'};
    first.set(k,r);
  }
  const locked=h.calls.filter(c=>h.behaviors.every(b=>first.has(c.call+' '+b))).length;
  return locked<h.calls.length?{state:'open',locked,of:h.calls.length}:{state:'complete',rows:mine};
}
