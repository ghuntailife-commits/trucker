// A hard dollar limit for one private validation run (George, 2026-12-22: $3.00 in total). Before each request it sets
// aside the most that request could cost and writes that down. A request whose charge is never confirmed keeps its whole
// reserve for good, so a crash, a timeout or a second start can't spend past the limit. Not used by the live site.
import {changeFile} from './privateFile';
import {costOf,type Usage} from '../ai/spend';

/** Checked against Anthropic's published prices on 2026-12-22, per million tokens: input 2, output 10, 5-minute cache
 *  write 2.50, cache read 0.10. Writing to the cache is the dearest way to send input. */
export const PRICED={model:'claude-sonnet-5-5',input:2.5,output:10};
/** Room for the 1.1x charge on some regions, and for the few hundred tokens the provider adds for tools. */
const MARGIN=1.1,EXTRA=1000;
type Sized={model:string;max_tokens:number};
/** The most one request can cost. A token is at least one byte, so the request's size in bytes is more than its tokens. */
export function mostItCanCost(request:Sized){
  if(request.model!==PRICED.model)throw Error('No checked price for this model');
  if(!Number.isInteger(request.max_tokens)||request.max_tokens<1)throw Error('No limit on the answer');
  return MARGIN*((Buffer.byteLength(JSON.stringify(request))+EXTRA)*PRICED.input+request.max_tokens*PRICED.output)/1e6;
}
type Line={id:string;reserved:number;/** from the provider's own token counts */usd?:number;usage?:Usage;ms?:number};
export class CapReached extends Error{}
/** Every start and every process works from the file itself, never from its own copy, so two runs share one limit. */
export function openLedger(path:string,limit:number){
  const change=<R,>(f:(lines:Line[])=>R,save=true)=>changeFile<Line,R>(path,lines=>{
    if(lines.some(l=>typeof l?.id!=='string'||!Number.isFinite(l.reserved)))throw Error('Spending record unreadable');
    return f(lines);
  },save);
  const now=()=>change(lines=>lines,false);
  /** Confirmed charges, plus the full reserve of anything unconfirmed. */
  const total=(lines:Line[])=>lines.reduce((n,l)=>n+(l.usd??l.reserved),0);
  now();   // stops here if the record can't be read
  return {get lines(){return now()},committed:()=>total(now()),
    confirmed:()=>now().reduce((n,l)=>n+(l.usd??0),0),
    unconfirmed:()=>now().filter(l=>l.usd==null),
    /** Sends once, or throws CapReached without sending. */
    async spend<T extends {model:string;usage:Usage}>(id:string,request:Sized,send:()=>Promise<T>):Promise<T>{
      const reserved=mostItCanCost(request);
      change(lines=>{
        if(lines.some(l=>l.id===id))throw Error('Already sent');
        if(total(lines)+reserved>limit)throw new CapReached('Spending limit');
        lines.push({id,reserved});
      });
      const start=Date.now(),answer=await send();
      const usd=MARGIN*costOf(answer.model,answer.usage),sure=answer.model.startsWith(PRICED.model)&&Number.isFinite(usd)&&usd>0;
      // The answer is paid for. If its cost can't be written down, the whole reserve simply stays.
      try{change(lines=>{Object.assign(lines.find(l=>l.id===id)!,{ms:Date.now()-start,usage:answer.usage,...(sure?{usd}:{})})})}
      catch{console.error('spending record: could not save a cost, keeping its full reserve')}
      return answer;
    }};
}
