import {expect,it} from 'vitest';
import {contactSignals,weekOfCalls} from '../src/contacts/signals';
import {contact,et,TZ} from './helpers';
import type {LogEvent} from '../src/rules/types';

const phone='2025550100';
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

