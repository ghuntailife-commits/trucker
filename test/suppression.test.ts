import {expect,it,vi} from 'vitest';
import {numbersOf,phoneKey,stopRequest,RESTRICTED,UNAVAILABLE} from '../src/suppression/rules';
import {lookup,outreachError,callError} from '../src/suppression/server';
import {contactSignals,weekOfCalls} from '../src/contacts/signals';
import {contact,et,TZ} from './helpers';
import type {LogEvent} from '../src/rules/types';

const phone='2025550100';
function database(fail=false){
 return {from:()=>({select:()=>({is(){return this},in:(_:string,keys:string[])=>{
  if(fail)throw Error('offline');
  if(keys.length>100)throw Error('oversized');
  return {data:keys.filter(n=>n===phone).map(phone=>({phone})),error:null};
 }})})} as unknown as Parameters<typeof lookup>[0];
}
it('matches shared and secondary numbers, including country code',()=>{
 expect(numbersOf({phone:'',backup:'+1 (202) 555-0100',spouse:{phone:'2025550101'}})).toEqual([phone,'2025550101']);
 expect(phoneKey('44'+phone)).toBe('');
});
it('handles opt-out keywords without treating ordinary messages as opt-outs',()=>{
 for(const text of ['Stop', ' STOPALL ','unsubscribe'])expect(stopRequest(text)).toBe(true);
 expect(stopRequest('cancel','STOP')).toBe(true);
 expect(stopRequest('end',true)).toBe(true);
 for(const text of ['cancel','end','quit','Stop!','revoke','opt out','START','when should I stop by?',''])expect(stopRequest(text)).toBe(false);
});
it('checks every batch, including the final phone',async()=>{
 const keys=Array.from({length:205},(_,i)=>String(3035550000+i));
 expect(await lookup(database(),[...keys,phone,'1'+phone])).toEqual(new Set([phone]));
});
it('denies restricted destinations and verification failures',async()=>{
 expect(await outreachError(database(),'1'+phone)).toBe(RESTRICTED);
 expect(await outreachError(database(true),phone)).toBe(UNAVAILABLE);
 expect(await outreachError(database(),'2025550101')).toBeNull();
 expect(await outreachError(database(),'')).toBeTruthy();
});
it('flags both shared rows and scopes the chart to current contacts and dates',()=>{
 const a=contact({phone}),b=contact({backup:'1'+phone,addedAt:et(1,10)});
 const event:LogEvent={...a,at:et(14,19),contactId:a.id,kind:'Dial',count:3};
 const log:LogEvent[]=[event,{...event,at:et(2,13)},{...event,contactId:'other'},{...event,kind:'Tag',reach:true}];
 const flags=contactSignals([a,b],log,et(15,6),[8,21]);
 expect(flags.get(a.id)).toEqual(expect.arrayContaining(['duplicate','quiet','fatigue']));
 expect(flags.get(b.id)).toEqual(expect.arrayContaining(['duplicate','idle']));
 const week=weekOfCalls(log,new Set([a.id]),et(15,6),TZ);
 expect(week).toHaveLength(7);
 expect(week[5]).toMatchObject({dials:3,reached:1});
 expect(week.reduce((n,x)=>n+x.dials,0)).toBe(3);
});

it('uses one bounded lookup for voice and logs outages without numbers',async()=>{
 vi.useFakeTimers();
 const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
 const read=vi.fn().mockResolvedValueOnce({data:[{phone}],error:null})
   .mockRejectedValueOnce(Error('offline')).mockReturnValueOnce(new Promise(()=>{}));
 const chain={select:()=>chain,eq:()=>chain,is:()=>chain,limit:()=>chain,abortSignal:read};
 const db={from:()=>chain} as unknown as Parameters<typeof callError>[0];
 try{
   expect(await callError(db,phone)).toBe(RESTRICTED);
   expect(await callError(db,phone)).toBeNull();
   const pending=callError(db,phone);
   await vi.advanceTimersByTimeAsync(1500);
   expect(await pending).toBeNull();
   expect(read).toHaveBeenCalledTimes(3);
   expect(warn).toHaveBeenCalledTimes(2);
   expect(JSON.stringify(warn.mock.calls)).not.toContain(phone);
 }finally{warn.mockRestore();vi.useRealTimers();}
});
