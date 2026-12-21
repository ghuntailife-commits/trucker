import { describe,it,expect } from 'vitest';
import { calendarCheck,slotText } from '../src/calendar/bookingCheck';
import { parseWhenFor } from '../src/rules/parseWhen';
import { TAGS } from '../src/rules/tags';
import { dueReminders,groupDue,occurrence } from '../app/ui/reminders';
import type { Contact } from '../src/rules/types';

const tz = 'America/New_York', t = Date.parse('2026-12-21T16:00:00Z'), m=60000;
const contact=(id:string,at=t,tag:string=TAGS.scheduled)=>({id,tag,callAt:at,first:id,last:'Test',company:'Sample'} as Contact);
const hours={start:540,end:1200,days:[1,2,3,4,5]};
describe('Dispatch appointment review',()=>{
  it('deduplicates copies of a contact and sorts confirmed first',()=>{
    const due=dueReminders([contact('a'),contact('b'),contact('a')],t);
    expect(groupDue(due,new Set(['b'])).map(g=>g.list.map(r=>r.id))).toEqual([['b','a']]);
  });
  it('keeps callbacks and events separate from appointments',()=>{
    expect(groupDue(dueReminders([contact('a'),contact('z',t,TAGS.callback)],t,[10],[{id:'ev',title:'Call',start:t,alerts:[0]}]),new Set())).toHaveLength(3);
  });
  it('shares a snooze identity across phases but not moves',()=>{
    const active=(at:number,now:number)=>dueReminders([contact('a',at)],now)[0];
    expect(occurrence(active(t,t-5*m))).toBe(occurrence(active(t,t)));
    expect(occurrence(active(t,t))).not.toBe(occurrence(active(t+m,t)));
    expect(dueReminders([contact('a',t,TAGS.sold),contact('b',t,TAGS.noshow)],t)).toEqual([]);
  });
  it('offers free slots after overlapping callbacks, personal and Google events',()=>{
    const check=calendarCheck([contact('a'),contact('b',t+30*m,TAGS.callback)],
      [{id:'1',title:'Team',start:t+60*m,mins:60}], [{start:t+120*m,end:t+150*m}],hours,tz,t-60*m);
    expect(check(t)?.alternatives).toEqual([t+150*m,t+180*m,t+210*m]);
    expect(check(t,'a')).toBeNull();
    expect(check(t-30*m)).toBeNull();
    expect(check(t-15*m)?.reason).toBe('appointment');
  });
  it('respects working days and retains the selected instant for another contact zone',()=>{
    const check=calendarCheck([contact('a')],[],[],{...hours,days:[2]},tz,t-m);
    const first=check(t)!.alternatives[0];
    expect(first).toBe(Date.parse('2026-12-22T14:00:00Z'));
    expect(parseWhenFor(slotText(first,tz),t,tz,'America/Los_Angeles')).toMatchObject({date:first});
  });
});
