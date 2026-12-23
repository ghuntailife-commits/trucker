import {adminDb,whoIsCalling} from '../../../../src/live/server';
import {changeBook,emptyBook,type Book} from '../../../../src/pos/decisions';
export const dynamic='force-dynamic';
const key='dispatch-pos-decisions-v1',part='all',owner='shared';
const send=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function handle(req:Request,write:boolean){
  try{
    const db=adminDb(),me=await whoIsCalling(db,req.headers.get('authorization'));
    if('error' in me)return send({error:'Sign in to Dispatch.'},401);
    if(write && me.role!=='admin')return send({error:'Only admins can change coverage.'},403);
    const {data,error}=await db.from('kv').select('value').match({key,part,owner}).maybeSingle();
    if(error)throw error;
    const book:Book=data?data.value:emptyBook;
    if(!Number.isSafeInteger(book.version)||!Array.isArray(book.entries)||!Array.isArray(book.history))throw Error();
    if(!write)return send(me.role==='admin'?book:{...book,history:[]});
    const input=await req.json().catch(()=>null);
    if(input?.version!==book.version)return send({error:'Another decision was saved. Refresh and check again.'},409);
    let value:Book;
    try{value=changeBook(book,input,me.agentId,Date.now())}
    catch(e){return send({error:(e as Error).message},400)}
    const updated_at=new Date().toISOString();
    const saved=data?await db.from('kv').update({value,updated_at}).match({key,part,owner}).eq('value->>version',String(book.version)).select('part').maybeSingle()
      :await db.from('kv').insert({key,part,owner,value,updated_at}).select('part').maybeSingle();
    if(saved.error?.code==='23505'||(!saved.error&&!saved.data))return send({error:'Another decision was saved. Refresh and check again.'},409);
    if(saved.error)throw saved.error;
    return send(value);
  }catch{return send({error:'Cannot confirm the latest plan decisions. Refresh and try again.'},503)}
}
export const GET=(req:Request)=>handle(req,false);
export const POST=(req:Request)=>handle(req,true);
