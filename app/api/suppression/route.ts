import {NextResponse} from 'next/server';
import {adminDb,whoIsCalling} from '../../../src/live/server';
import {callError,lookup,suppress} from '../../../src/suppression/server';
import {phoneKey,UNAVAILABLE} from '../../../src/suppression/rules';
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:Request){
 try{
  const db=adminDb(),me=await whoIsCalling(db,req.headers.get('authorization'));
  if('error' in me || me.role==='boss')return json({error:'Access denied'},403);
  const body=await req.json();
  if(body.action==='call' && phoneKey(body.phone)){
   return json({problem:await callError(db,body.phone)});
  }
  if(body.action==='remove'||body.action==='list'){
   if(me.role!=='admin')return json({error:'Access denied'},403);
   const owner=await db.from('dispatch_registry_owner').select('agent_id').eq('agent_id',me.agentId).maybeSingle();
   if(owner.error)throw owner.error;
   if(!owner.data)return json({error:'Access denied'},403);
  }
  if(body.action==='remove'){
   if(!Number.isSafeInteger(body.id)||!phoneKey(body.phone)||typeof body.recordedAt!=='string')
     return json({error:'Invalid entry'},400);
   const {data,error}=await db.from('dispatch_suppression')
     .update({released_at:new Date().toISOString(),released_by:me.agentId})
     .eq('id',body.id).eq('phone',phoneKey(body.phone)).eq('recorded_at',body.recordedAt)
     .is('released_at',null).select('id');
   if(error)throw error;
   if(data?.length!==1)return json({error:'Entry changed. Refresh first.'},409);
   return json({ok:true});
  }
  if(body.action==='list'){
   let query=db.from('dispatch_suppression').select('*').is('released_at',null).order('id',{ascending:false}).limit(100);
   if(Number.isSafeInteger(body.before))query=query.lt('id',body.before);
   const digits=String(body.search??'').replace(/\D/g,'').slice(-10);
   if(digits)query=query.like('phone','%'+digits+'%');
   const {data,error}=await query;
   if(error)throw error;
   return json({entries:data});
  }
  if(body.action==='block'&&phoneKey(body.phone)){
   await suppress(db,body.phone,me.agentId,'Dispatch','Do not call',String(body.name??''));
   return json({ok:true});
  }
  if(body.action==='check'&&Array.isArray(body.phones)&&body.phones.length<=500&&body.phones.every((x:unknown)=>phoneKey(x))){
   return json({blocked:[...await lookup(db,body.phones)]});
  }
  return json({error:'Invalid request'},400);
 }catch{return json({error:UNAVAILABLE},503);}
}
