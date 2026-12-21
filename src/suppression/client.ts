import {db,LIVE} from '../live/supabase';
import {phoneKey,numbersOf,RESTRICTED,UNAVAILABLE,type PhoneRow} from './rules';
export async function registry<T>(body:object):Promise<T>{
 const {data}=await db().auth.getSession();
 const r=await fetch('/api/suppression',{method:'POST',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error(UNAVAILABLE);
 return r.json();
}
export async function blockedRows<T extends PhoneRow>(rows:T[]){
 const blocked=new Set<string>();
 const phones=[...new Set(rows.flatMap(numbersOf))];
 if(LIVE)for(let i=0;i<phones.length;i+=500){
   const res=await registry<{blocked:string[]}>({action:'check',phones:phones.slice(i,i+500)});
   for(const n of res.blocked)blocked.add(n);
 }
 return new Set(rows.filter(c=>numbersOf(c).some(p=>blocked.has(p))));
}
// Native tel links have no carrier webhook. Ask the server once at handoff.
export async function checkNativeCall(phone:string){
 if(!LIVE)return null;
 if(!phoneKey(phone))return 'Use a valid ten-digit number.';
 try{return (await registry<{problem:string|null}>({action:'call',phone})).problem;}
 catch{return UNAVAILABLE;}
}
export async function checkNumber(phone:string){
 if(!LIVE)return null;
 if(!phoneKey(phone))return 'Use a valid ten-digit number.';
 try{return (await blockedRows([{phone}])).size?RESTRICTED:null;}catch{return UNAVAILABLE;}
}
export async function recordDnc(phone:string,name:string){
 if(!LIVE)return true;
 try{return (await registry<{ok:boolean}>({action:'block',phone,name})).ok;}catch{return false;}
}
