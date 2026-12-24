import {it,expect} from 'vitest';
import {analyze,bookings,comparisons,textCoverage,type Booking,type Evidence} from '../src/reports/showPatterns';
import {TAGS} from '../src/rules/tags';
import {contact,TZ,et} from './helpers';
const booked=et(16,9), start=et(18,14), resolved=et(18,15);
const phone='2025550149';
const b:Booking={booked,start,resolved,shown:true,phone,note:''};
const c=contact({id:'a',phone,notes:'11/16: Scheduled Wed 11/18 2:00 PM - will kit and discount card'});
const tag=(at:number,tag:string)=>({at,kind:'Tag' as const,contactId:c.id,tag,count:1,dials:2,list:'Texas',first:'Test',last:'Case',phone});
const first=tag(booked,TAGS.scheduled), result=tag(resolved,TAGS.presented);
const range={from:resolved,to:resolved+3600000,label:'One hour'};
const call:Evidence={type:'call',phone,at:booked,id:'c',seconds:180,call:'1'};
const tx:Evidence={type:'transcript',phone,at:booked+600000,id:'t',call:'1',text:'Can I count on you at 6 pm? How was your day?'};
const sms:Evidence={type:'out',phone,at:start-600000,id:'m',text:'Appointment reminder'};
const reply:Evidence={type:'in',phone,at:start-500000,id:'r',text:'YES!'};
it('deduplicates a move and a later sale, and recognizes the dated booking note',()=>{
 const v=bookings([result,first,tag(booked+100,TAGS.scheduled),tag(resolved+1,TAGS.sold)],[c],range,TZ);
 expect(v.rows).toHaveLength(1);
 expect(v.rows[0]).toMatchObject({start,shown:true,booked});
 expect(analyze(v.rows,[])[0].topics).toBe(2);
 expect(analyze(v.rows,[],true)[0].topics).toBeUndefined();
});
it('keeps no-shows but excludes pending, immediate and unbooked outcomes',()=>{
 expect(bookings([first,tag(resolved,TAGS.noshow)],[c],range,TZ).rows[0].shown).toBe(false);
 expect(bookings([first],[c],range,TZ).rows).toEqual([]);
 expect(bookings([first,tag(booked+1,TAGS.calledInto),result],[c],range,TZ).rows).toEqual([]);
 expect(bookings([result],[c],range,TZ).unmatched).toBe(1);
});
it('omits ambiguous household numbers and moved slots',()=>{
 expect(bookings([first,result],[c,{...c,id:'b'}],range,TZ).rows[0].phone).toBe('');
 expect(bookings([first,result],[{...c,notes:c.notes+' | Appointment moved to 3 PM'}],range,TZ).rows[0].start).toBeUndefined();
});
it('omits a number that is also saved on someone in a POS household',()=>{
 const pos={...c,id:'p',list:'POS',phone:'2025550188',backup:'',pos:{policies:[],people:[{id:'1',name:'A',roles:[],numbers:[{id:'n',num:first.phone,label:'Mobile'}]}]}};
 expect(bookings([first,result],[c],range,TZ).rows[0].phone).toBe(first.phone);
 expect(bookings([first,result],[c,pos],range,TZ).rows[0].phone).toBe('');
});
it('links delayed transcripts by call id and limits analysis to the booking conversation',()=>{
 const a=analyze([b],[call,call,tx])[0];
 expect(a.duration).toBe(180);
 expect(a.cues['Attendance commitment']).toBe(true);
 expect(a.cues['Rapport question']).toBe(true);
 expect(analyze([b],[call,{...tx,call:'2'}])[0].transcript).toBe(false);
 expect(analyze([b],[call,{...call,id:'second'},tx])[0].duration).toBeUndefined();
});
it('does not count late, ambiguous or negative replies as confirmations',()=>{
 expect(analyze([b],[sms,reply])[0].messages?.['Confirmation reply']).toBe(true);
 for(const r of [{...reply,at:start},{...reply,at:booked},{...reply,text:'Yes but I need to cancel'},{...reply,phone:'2025550150'}])
   expect(analyze([b],[sms,r])[0].messages?.['Confirmation reply']).toBe(false);
 expect(analyze([b],[reply])[0].messages?.['Confirmation reply']).toBeUndefined();
});
it('separates logged reminders from ordinary texts and excludes unknown times',()=>{
 expect(analyze([b],[{...sms,automatic:true,text:''}])[0].messages?.['Logged reminder']).toBe(true);
 expect(analyze([b],[sms])[0].messages?.['Logged reminder']).toBe(false);
 expect(analyze([{...b,start:undefined}],[sms])[0].messages).toBeUndefined();
});
it('does not treat missing conversation evidence as absence or rank tiny samples',()=>{
 const records=[...analyze([b],[call,tx]),...analyze([{...b,shown:false,note:'Hello'}],[]),...analyze([b],[])];
 const v=comparisons(records).find(x=>x.label==='Attendance commitment')!;
 expect([v.yes.n,v.no.n,v.diff,v.eligible]).toEqual([1,1,100,false]);
 expect(comparisons([])[0].diff).toBeNull();
});

it('only accepts Truckers bookings and outcomes regardless of Results filters',()=>{
 for(const list of ['POS','Hardcards','hardcards ','Unknown','']){
   expect(bookings([{...first,list},result],[c],range,TZ).rows).toHaveLength(0);
   expect(bookings([first,{...result,list}],[c],range,TZ).rows).toHaveLength(0);
   expect(bookings([first,result],[{...c,list}],range,TZ).rows).toHaveLength(0);
 }
 for(const list of ['Truckers','WV','West Virginia',' Texas '])
   expect(bookings([{...first,list},{...result,list}],[],range,TZ).rows).toHaveLength(1);
});
it('protects cross-list phone collisions and distinguishes time mentions',()=>{
 const other={...c,id:'b',list:'POS'};
 const rows=bookings([first,result],[c,other],range,TZ).rows;
 expect(rows[0].phone).toBe('');
 expect(analyze(rows,[call,tx])[0].transcript).toBe(false);
 expect(analyze([b],[call,tx])[0].cues['Time mentioned']).toBe(true);
});

it('keeps calls but withholds text comparisons when no-shows lack reliable start times',()=>{
 const rows=analyze([b,{...b,shown:false,start:undefined}],[call,sms]);
 expect(textCoverage(rows)).toEqual({shows:1,totalShows:1,missed:0,totalMissed:1,eligible:false});
 expect(comparisons(rows).some(x=>x.group==='Text activity')).toBe(false);
 expect(rows[1].duration).toBe(180);
 expect(comparisons(analyze([b,{...b,shown:false}],[sms])).some(x=>x.group==='Text activity')).toBe(true);
 expect(textCoverage(analyze([{...b,phone:''}],[])).eligible).toBe(false);
});
it('anchors the final two hours to the appointment and excludes incomplete windows',()=>{
 const key='Text in final two hours', boundary=start-120*60000;
 const flag=(row:Booking,at:number)=>analyze([row],[{...sms,at}])[0].messages?.[key];
 expect(flag(b,boundary)).toBe(true);
 expect(flag(b,boundary-1)).toBe(false);
 expect(flag(b,start)).toBe(false);
 expect(flag({...b,resolved:start-60000},boundary-1)).toBeUndefined();
 expect(flag({...b,booked:boundary+1},start-60000)).toBeUndefined();
});

it('keeps one documented slot through 72 hours of reporting delay without moving the text cutoff',()=>{
 const hour=3600000;
 const match=(delay:number,entry=c)=>bookings([first,tag(start+delay,TAGS.noshow)],[entry],
   {from:booked,to:start+4*24*hour,label:'Week'},TZ).rows[0];
 for(const hours of [12.1,19,43,72]){
   const row=match(hours*hour);
   expect(row).toMatchObject({start,shown:false});
   expect(analyze([row],[{...sms,at:start+1}])[0].messages?.['Appointment text']).toBe(false);
 }
 expect(match(72*hour+1).start).toBeUndefined();
 expect(match(-hour).start).toBe(start);
 expect(match(-hour-1).start).toBeUndefined();
 for(const notes of ['',c.notes+' | Appointment moved to 3 PM',c.notes+' | '+c.notes,c.notes+' appt 11/18 3:00 PM'])
   expect(match(43*hour,{...c,notes}).start).toBeUndefined();
});

it('requires at least 80% text coverage per outcome and at most ten points between groups',()=>{
 const samples=(shown:boolean,n:number,usable:number)=>analyze(Array.from({length:n},(_,i)=>({
   ...b,shown,start:i<usable?start:undefined,
 })),[sms]);
 const set=(yes:number,no:number)=>[...samples(true,100,yes),...samples(false,100,no)];
 for(const [yes,no,allowed] of [[80,90,true],[90,80,true],[100,99,true],[79,80,false],[80,79,false],[91,80,false],[80,91,false]] as const){
   const rows=set(yes,no), text=comparisons(rows).find(x=>x.label==='Appointment text');
   expect(textCoverage(rows).eligible).toBe(allowed);
   expect(!!text).toBe(allowed);
   if(allowed)expect(text?.yes.n).toBe(yes+no);
 }
 expect(textCoverage([...samples(true,10,9),...samples(false,5,4)]).eligible).toBe(true);
 expect(textCoverage(samples(true,10,10)).eligible).toBe(false);
 expect(textCoverage(samples(false,10,10)).eligible).toBe(false);
 expect(textCoverage([]).eligible).toBe(false);
});
