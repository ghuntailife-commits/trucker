import {expect,it,vi} from 'vitest';
import type {Reviewed} from '../src/reports/showInsights';
import {bookingEvidence} from '../app/ui/showInsights';

vi.mock('../src/live/supabase',()=>({LIVE:false,db:()=>{throw Error('No live requests')}}));

function call(keys:('recap'|'repeat')[],unknown:Reviewed['unknown']=[]):Reviewed{
  return {id:'demo',lines:[],turns:0,clientShare:0,longestAgentRun:0,
    sample:{shown:true,transcript:true,note:false,cues:{}},unknown,
    findings:keys.map(key=>({key,turns:[1]}))};
}
it('counts client read-back and agent recap separately, including overlap',()=>{
  expect(bookingEvidence([call(['repeat']),call(['recap']),call(['repeat','recap']),call(['recap'])])).toEqual([
    {key:'repeat',detected:2,usable:4,excluded:0},
    {key:'recap',detected:3,usable:4,excluded:0}
  ]);
});
it('excludes unverified findings only for the affected speaker',()=>{
  expect(bookingEvidence([call(['repeat','recap'],['repeat']),call([],['repeat'])])).toEqual([
    {key:'repeat',detected:0,usable:0,excluded:2},
    {key:'recap',detected:1,usable:2,excluded:0}
  ]);
});
