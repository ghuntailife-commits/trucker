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

import {exampleDialogue} from '../app/ui/showInsights';
import {cues} from '../src/reports/showInsights';
import {validateObservation} from '../src/coach/showAnalysis';
it('scripts all behaviors with valid turns and both comparison groups for the new eight',()=>{
  const counts=new Map<string,number>();
  for(let i=0;i<96;i++){
    const {lines,findings}=exampleDialogue(i);
    const result=validateObservation({usable:true,findings},lines);
    expect('reading' in result && result.reading.findings).toEqual(findings);
    for(const f of findings)counts.set(f.key,(counts.get(f.key)??0)+1);
  }
  expect(counts.size).toBe(cues.length);
  for(const k of ['offer','agree','confirm','flexible','urgency','decider','followup','fallback']){
    expect(counts.get(k)).toBeGreaterThanOrEqual(10);
    expect(counts.get(k)).toBeLessThanOrEqual(86);
  }
});

import {skipGroups} from '../app/ui/showInsights';
import {skipLabels} from '../src/reports/showInsights';
it('counts each skip reason and keeps original call numbers',()=>{
  const rows=(['coverage','unmatched','moved','changed','moved'] as const).map((key,i)=>({label:skipLabels[key],number:2*i+1}));
  expect(skipGroups(rows)).toEqual([[skipLabels.moved,[5,9]],[skipLabels.coverage,[1]],[skipLabels.unmatched,[3]],[skipLabels.changed,[7]]]);
  expect(skipGroups([])).toEqual([]);
});

import {leftOut} from '../app/ui/showInsights';
it('says when the skipped calls turned out differently from the reviewed ones',()=>{
  const calls=(shows:number,n:number)=>Array.from({length:n},(_,i)=>({shown:i<shows})),read=(shows:number,n:number)=>calls(shows,n).map(sample=>({sample}));
  expect(leftOut(read(11,41),calls(1,9))).toEqual({text:'1 of 9 skipped calls showed, compared with 11 of 41 reviewed.',uneven:true});
  expect(leftOut(read(5,10),calls(5,10))!.uneven).toBe(false);
  expect(leftOut([],calls(1,2))).toBeNull();expect(leftOut(read(1,2),[])).toBeNull();
});

import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ShowInsights} from '../app/ui/showInsights';
it('never promises one charge or a guaranteed save',()=>{
  const text=renderToStaticMarkup(createElement(ShowInsights,{samples:[],agent:'a'})).replace(/<[^>]+>/g,' ');
  for(const said of ['can be charged, even if no answer comes back or the result can’t be saved','Opening a saved result is free','is a new request and can cost again','can still be charged'])expect(text).toContain(said);
  expect(text).not.toMatch(/sent (?:to Claude )?once|charged once|one request|still finishes and is saved|results are saved/i);
});
