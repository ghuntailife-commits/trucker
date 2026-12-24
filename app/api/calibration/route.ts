// AI Calibration: George only, by name, checked here on every request. Off unless AI_CALIBRATION is set. It never asks an AI,
// and never writes what was said, who was called, or an error's details anywhere.
import { z } from 'zod';
import { adminDb,whoIsCalling } from '../../../src/live/server';
import { Action,NOTE_DAYS,Refused,calibrate } from '../../../src/calibration/service';
import { bringIn,calibrationOn,calibrationStore,expireNotes,loadCall,mayCalibrate,type SavedRow } from '../../../src/calibration/server';
import { startOfDay } from '../../../src/rules/time';

export const dynamic='force-dynamic';
export const maxDuration=60;
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
// The same answer whether it is off, missing, or not yours, so it doesn't say that it exists.
const nothing=()=>reply({error:'Not found.'},404);
const finding=z.object({key:z.string().max(20),turns:z.array(z.number().int().min(1).max(450)).max(4)});
const Bring=z.object({action:z.literal('bring'),row:z.object({key:z.literal('dispatch-show-ai-calls'),part:z.string().regex(/^[0-9a-f]{32}$/),
  value:z.object({calls:z.array(z.object({booked:z.array(z.number().int().positive().max(8.64e15)).max(20),
    results:z.record(z.string().regex(/^[0-9a-f]{12}$/),z.object({rev:z.string().max(64),at:z.number(),outcome:z.union([z.object({reading:z.object({findings:z.array(finding).max(40),unknown:z.array(z.string().max(20)).max(40).optional()})}),z.object({skipped:z.literal(true)})])}))})).max(20)})})});

export async function GET(req:Request){
  try{
    if(!calibrationOn())return reply({on:false});
    const db=adminDb(),me=await whoIsCalling(db,req.headers.get('authorization'));
    if(!mayCalibrate(me))return reply({on:false});
    await expireNotes(db,NOTE_DAYS);
    return reply({on:true});
  }catch{return reply({on:false})}
}
export async function POST(req:Request){
  try{
    if(!calibrationOn())return nothing();
    const db=adminDb(),me=await whoIsCalling(db,req.headers.get('authorization'));
    if(!mayCalibrate(me))return nothing();
    const body=await req.json().catch(()=>null);
    if(body?.action==='bring'){
      const b=Bring.safeParse(body);
      return b.success?reply(await bringIn(db,b.data.row as unknown as SavedRow)):reply({error:'That file doesn’t hold saved AI answers.'},400);
    }
    const a=Action.safeParse(body);
    if(!a.success)return reply({error:'Something in that request wasn’t right.'},400);
    return reply(await calibrate(calibrationStore(db),loadCall(db),a.data,{today:startOfDay(Date.now(),'America/New_York')}));
  }catch(e){
    if(e instanceof Refused)return reply({error:e.message},e.status);
    return reply({error:'That didn’t go through. Try again.'},502);
  }
}
