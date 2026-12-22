import {expect,it} from 'vitest';
import {upcomingContacts} from '../src/today/queuePreview';
const line=['callback','anchor','b','a','d','c'].map(id=>({contact:{id}}));
it('keeps the auto-dial order after a callback cuts in',()=>{
  expect(upcomingContacts(line,'callback')).toEqual(line.slice(1,5));
  expect(line[0].contact.id).toBe('callback');
});
it('does not drop the head during a manual selection',()=>{
  expect(upcomingContacts(line,'done')).toEqual(line.slice(0,4));
  expect(upcomingContacts(line,'anchor')).toEqual([line[0],line[2],line[3],line[4]]);
});
it('does not invent a contact at the end',()=>{
  expect(upcomingContacts([])).toEqual([]);
  expect(upcomingContacts(line.slice(0,1),'callback')).toEqual([]);
});
