import type {SupabaseClient} from '@supabase/supabase-js';
import {phoneKey,RESTRICTED,UNAVAILABLE} from './rules';
export async function lookup(db:SupabaseClient,phones:string[]){
 const blocked=new Set<string>();
 const keys=[...new Set(phones.map(phoneKey).filter(Boolean))];
 for(let i=0;i<keys.length;i+=100){
   const {data,error}=await db.from('dispatch_suppression').select('phone').in('phone',keys.slice(i,i+100));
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
export async function suppress(db:SupabaseClient,phone:string,agent:string,source:string,reason:string,name=''){
 const key=phoneKey(phone);
 if(!key)throw Error('Invalid number');
 const {error}=await db.from('dispatch_suppression').upsert({phone:key,agent,source,reason,contact_name:name.slice(0,140)},{onConflict:'phone,agent,source,reason',ignoreDuplicates:true});
 if(error)throw Error(UNAVAILABLE);
}
