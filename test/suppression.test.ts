import {expect,it,vi} from 'vitest';
import {numbersOf,phoneKey,stopRequest,RESTRICTED,UNAVAILABLE} from '../src/suppression/rules';
import {lookup,outreachError,callError} from '../src/suppression/server';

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
