import {expect,it} from 'vitest';
import {saidTimes,sameSlot} from '../src/coach/spokenTime';
const h=(n:number,m=0)=>(n%12)*60+m;
it.each([
 ['Agent: Booked for Tuesday at six.',['tuesday'],[h(6)]],
 ['Contact: Tomorrow, 6:30 PM works.',['tomorrow'],[h(6,30)]],
 ['Contact: six thirty tonight',['today'],[h(6,30)]],
 ['Agent: Would six or seven work better?',[],[h(6),h(7)]],
 ['Contact: Seven works better.',[],[h(7)]],
 ['Contact: Half past five on Friday.',['friday'],[h(5,30)]],
 ['Contact: quarter to seven',[],[h(6,45)]],
 ['Agent: noon on Monday',['monday'],[h(12)]],
 ['Contact: Thursday evening 7',['thursday'],[h(7)]],
 ['Contact: 7 o’clock Wednesday',['wednesday'],[h(7)]],
 ['Agent: Let me check. Seven.',[],[h(7)]],
 ['Agent: 6 p.m. tomorrow',['tomorrow'],[h(6)]],
])('reads %s',(line,days,times)=>expect(saidTimes(line)).toMatchObject({days,times}));
it.each(['Contact: I have six kids.','Agent: It takes about ten minutes.','Contact: I drove for 12 years.','Contact: Okay, sounds good.',
 'Agent: around 5 percent','Contact: One of us will be there.','Contact: After two years I quit.','Contact: Route 6 is closed.','Agent: Four, wow.','Contact: Two of them.','Agent: at 100 dollars'])('finds no clock time in %s',line=>expect(saidTimes(line).times).toEqual([]));
it('matches a slot said back, and refuses another hour or another day',()=>{
 const slot=saidTimes('Agent: Tuesday at six');
 expect(sameSlot(saidTimes('Contact: Tuesday at 6 pm'),slot)).toBe(true);
 expect(sameSlot(saidTimes('Contact: tomorrow at six'),slot)).toBe(true);
 expect(sameSlot(saidTimes('Contact: Wednesday at six'),slot)).toBe(false);
 expect(sameSlot(saidTimes('Contact: Tuesday at seven'),slot)).toBe(false);
 expect(sameSlot(saidTimes('Contact: Tuesday'),slot)).toBe(false);
 expect(sameSlot(saidTimes('Contact: tonight at six'),saidTimes('Agent: tomorrow at six'))).toBe(false);
});
