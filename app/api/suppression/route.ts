import {NextResponse} from 'next/server';
import {adminDb,whoIsCalling} from '../../../src/live/server';
import {lookup,suppress} from '../../../src/suppression/server';
import {phoneKey,UNAVAILABLE} from '../../../src/suppression/rules';
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:Request){
 try{
  const db=adminDb(),me=await whoIsCalling(db,req.headers.get('authorization'));
  if('error' in me || me.role==='boss')return json({error:'Access denied'},403);
  const body=await req.json();
  if(body.action==='list'){
   if(me.agentId!=='george'||me.role!=='admin')return json({error:'Access denied'},403);
   let query=db.from('dispatch_suppression').select('*').order('id',{ascending:false}).limit(100);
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
