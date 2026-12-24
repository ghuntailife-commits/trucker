// The screen's side of AI Calibration. The demo build answers from made-up calls in this tab and never touches the network.
import { LIVE,db } from './supabase';
import type { Action,Home,Opened } from '../calibration/service';
import type { SavedRow } from '../calibration/server';

async function send(init:RequestInit={}){
  const {data}=await db().auth.getSession();
  if(!data.session)throw Error('Sign in again to continue.');
  return fetch('/api/calibration',{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token}});
}
/** Only the server knows whose this is. Anything but a clear yes is a no. */
export async function calibrationAccess():Promise<boolean>{
  if(!LIVE)return true;
  try{const r=await send();return r.ok&&(await r.json()).on===true}catch{return false}
}
async function post<T>(body:unknown):Promise<T>{
  const r=await send({method:'POST',body:JSON.stringify(body)}),value=await r.json().catch(()=>null);
  if(!r.ok||!value)throw Object.assign(Error(value?.error??'That didn’t go through. Try again.'),{gone:r.status===404});
  return value as T;
}
type Reply<A extends Action['action']>=A extends 'home'?Home:A extends 'open'|'lock'|'later'?Opened:A extends 'start'?{batch:string}:A extends 'note'?{note:string}:{ok:true};
export async function ask<A extends Action>(a:A):Promise<Reply<A['action']>>{
  if(LIVE)return post(a);
  const {demoAsk}=await import('../calibration/demo');
  try{return await demoAsk(a) as Reply<A['action']>}catch(e){throw Object.assign(e as Error,{gone:(e as {status?:number}).status===404})}
}
export const bring=(row:SavedRow)=>post<{added:number;already:number;left:Record<string,number>}>({action:'bring',row});
