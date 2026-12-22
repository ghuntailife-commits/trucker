import {expect,it,vi} from 'vitest';
import {badge,status} from '../app/ui/calendarPolish';
import type {CalItem} from '../src/calendar/events';

vi.mock('../app/ui/shared',()=>({TZ:'America/New_York'}));

const call:CalItem={key:'ci0',contactId:'demo',at:Date.UTC(2026,11,14,17),kind:'appt',label:'Called into',detail:'Presented, no sale'};

it('keeps historical Called into entries free of booking badges, even with a move note',()=>{
  expect(status(call)).toBeUndefined();
  expect(badge(status(call,{moved:true}))).toBeUndefined();
});
it('only assigns appointment marks to known booking labels',()=>{
  expect(status({...call,label:'Did they show?'})).toBeUndefined();
  expect(status({...call,label:'Other result'})).toBeUndefined();
  expect(status({...call,label:'Booked'})).toBe('pending');
  expect(status({...call,label:'Confirm'})).toBe('pending');
  expect(status({...call,label:'Booked'},{moved:true})).toBe('moved');
  expect(status({...call,label:'Confirmed'},{moved:true})).toBe('confirmed');
});
