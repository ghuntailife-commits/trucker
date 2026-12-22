import {it,expect} from 'vitest';
import {meetingLabel} from '../src/today/meetingLabel';

it('uses the current Dispatch clock without rounding a future appointment down',()=>{
  expect(meetingLabel(0,0)).toBe('Now');
  expect(meetingLabel(60001,60000)).toBe('In 1 min');
  expect(meetingLabel(48*60000,0)).toBe('In 48 min');
});
it('handles the hour boundary and unavailable times',()=>{
  expect(meetingLabel(3600000,0)).toBe('In 1 hr');
  expect(meetingLabel(5400000,0)).toBe('In 1 hr 30 min');
  expect(meetingLabel(NaN,0)).toBe('');
  expect(meetingLabel(0,1)).toBe('');
  expect(meetingLabel(0,60001)).toBe('');
});
