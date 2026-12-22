import {it,expect} from 'vitest';
import {dayLoad,wasMoved} from '../src/calendar/capacity';
const day=Date.parse('2026-12-21T00:00-05:00'),tz='America/New_York',h=3600000;
const hours={start:540,end:1020,days:[1]};
const block=(a:number,b:number)=>({start:day+a*h,end:day+b*h});
it('unions nested and partial overlaps and clips to remaining hours',()=>{
 expect(dayLoad(day,day+10*h,tz,hours,[block(16,18),block(8,11),block(10,12),block(10,11)],[])).toMatchObject({busy:180,free:240,total:420});
});
it('counts upcoming appointments independently of occupancy',()=>{
 expect(dayLoad(day,day+10*h,tz,hours,[],[9,11,18,24].map(t=>({key:String(t),contactId:'a',kind:'appt',at:day+t*h,label:t===11?'Confirmed':'Booked'})))).toMatchObject({count:2,confirmed:1});
});
it('does not invent open hours on closed or completed days',()=>{
 expect(dayLoad(day,day+18*h,tz,hours,[],[]).free).toBe(0);
 expect(dayLoad(day,day,tz,{...hours,days:[]},[block(10,14)],[])).toMatchObject({free:0,busy:0,off:true});
});
it('accounts for daylight saving time at the workday boundaries',()=>{
 const spring=Date.parse('2026-03-08T00:00-05:00');
 expect(dayLoad(spring,spring,tz,{...hours,days:[0]},[],[]).free).toBe(480);
});
it('uses only matching latest movement history',()=>{
 const line='12/20: Appointment moved in Google Calendar to 12/21, 2:00 PM';
 expect(wasMoved(line,day+14*h,tz)).toBe(true);
 expect(wasMoved(line,day+15*h,tz)).toBe(false);
 expect(wasMoved(line+' | 12/21: Scheduled Mon 12/21 2:00 PM',day+14*h,tz)).toBe(false);
});
