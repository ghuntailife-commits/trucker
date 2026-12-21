import type {SupabaseClient} from '@supabase/supabase-js';
import {phoneKey,RESTRICTED,UNAVAILABLE} from './rules';
export async function lookup(db:SupabaseClient,phones:string[]){
 const blocked=new Set<string>();
 const keys=[...new Set(phones.map(phoneKey).filter(Boolean))];
 for(let i=0;i<keys.length;i+=100){
   const {data,error}=await db.from('dispatch_suppression').select('phone').is('released_at',null).in('phone',keys.slice(i,i+100));
   if(error||!data||data.length>=1000) throw Error(UNAVAILABLE);
   for(const row of data)blocked.add(row.phone);
 }
 return blocked;
}
export async function outreachError(db:SupabaseClient,phone:string){
 const key=phoneKey(phone);
 if(!key)return 'Enter a valid ten-digit phone number.';
 try{return (await lookup(db,[key])).has(key)?RESTRICTED:null;}catch{return UNAVAILABLE;}
}
// Voice only. A carrier may still reject a call independently.
export async function callError(db:SupabaseClient,phone:string){
 const key=phoneKey(phone);
 if(!key)return 'Enter a valid ten-digit phone number.';
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout> | undefined;
 try{
   const query=db.from('dispatch_suppression').select('phone').eq('phone',key)
     .is('released_at',null).limit(1).abortSignal(controller.signal);
   const {data,error}=await Promise.race([query,new Promise<never>((_,reject)=>{
     timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},1500);
   })]);
   if(error||!data)throw Error('lookup failed');
   return data.length ? RESTRICTED : null;
 }catch{
   console.warn('Dispatch DNC voice lookup unavailable. Allowing unverified call.',{timeout:controller.signal.aborted});
   return null;
 }finally{clearTimeout(timer);}
}
export async function suppress(db:SupabaseClient,phone:string,agent:string,source:string,reason:string,name=''){
 const key=phoneKey(phone);
 if(!key)throw Error('Invalid number');
 const {error}=await db.from('dispatch_suppression').upsert({phone:key,agent,source,reason,contact_name:name.slice(0,140),recorded_at:new Date().toISOString(),released_at:null,released_by:null},{onConflict:'phone,agent,source,reason',ignoreDuplicates:false});
 if(error)throw Error(UNAVAILABLE);
}
