// Checks the rules in code against made-up calls. No model runs here, so nothing below measures how well the AI reads a call.
// An authorized local run can score saved answers: SHOW_VALIDATE=/private/file.json npx vitest run test/showValidation.test.ts
// The file is {gold:Labeled[],runs:[id,Run][]} and stays off GitHub. Only totals are printed.
import {readFileSync,writeFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {calls} from './fixtures/showCalls';
import {cues,type Cue} from '../src/reports/showInsights';
import {validateObservation} from '../src/coach/showAnalysis';
import {evaluate,GATE,rate,table,type Labeled,type Run} from '../src/coach/showValidation';

const names=new Map(cues.map(c=>[c[0],c[2]]));
const find=(key:Cue,turns:number[],lines:string[])=>{
  const r=validateObservation({usable:true,findings:[{key,turns}]},lines);
  return 'reading' in r?r.reading:null;
};
it('labels real turns, with examples for and against every behavior',()=>{
  expect(new Set(calls.map(c=>c.id)).size).toBe(calls.length);
  for(const c of calls){
    for(const t of [...Object.values(c.yes).flat(),...c.traps.flatMap(x=>x.turns)])expect(c.lines[t-1],c.id).toBeTruthy();
    for(const u of c.unsure??[])expect(c.yes[u],c.id+' '+u).toBeUndefined();
  }
  for(const [key] of cues){
    expect(calls.filter(c=>c.yes[key]).length,'for '+key).toBeGreaterThan(0);
    expect(calls.filter(c=>!c.yes[key]&&!c.unsure?.includes(key)).length,'against '+key).toBeGreaterThan(4);
  }
});
it('never refuses correctly cited evidence',()=>{
  for(const c of calls)for(const [key,turns] of Object.entries(c.yes) as [Cue,number[]][])
    expect(find(key,turns,c.lines)?.findings,`${c.id}: ${key} ${turns}`).toEqual([{key,turns}]);
});
it.each(calls.flatMap(c=>c.traps.filter(t=>t.stop==='code').map(t=>[c.id,names.get(t.key)!,t.why,t,c.lines] as const)))('%s: refuses %s (%s)',(_id,_n,_w,t,lines)=>{
  const r=find(t.key,t.turns,lines)!;
  expect(r.findings).toEqual([]);
  expect(r.unknown).toEqual([t.key]);   // refused evidence is unknown, never a no
});
it('is honest about the traps only the model can avoid',()=>{
  for(const c of calls)for(const t of c.traps.filter(t=>t.stop==='model'))expect(find(t.key,t.turns,c.lines)?.findings,`${c.id}: ${t.key}`).toHaveLength(1);
});
const gold:Labeled[]=calls;
const run=(c:typeof calls[number],findings:{key:Cue;turns:number[]}[]):[string,Run]=>[c.id,{answer:validateObservation({usable:true,findings},c.lines)}];
it('scores a perfect reader as perfect, and an always-no reader as zero recall',()=>{
  const good=evaluate(gold,new Map(calls.map(c=>run(c,(Object.entries(c.yes) as [Cue,number[]][]).map(([key,turns])=>({key,turns}))))),'made-up');
  for(const s of good.scores)expect([s.fp,s.fn,s.f1],s.key).toEqual([0,0,1]);
  const never=evaluate(gold,new Map(calls.map(c=>run(c,[]))),'made-up').scores.find(s=>s.key==='repeat')!;
  expect([never.tp,never.fn,never.recall.value,never.precision.value]).toEqual([0,calls.filter(c=>c.yes.repeat).length,0,null]);
});
it('counts skips, unknowns, unsure labels and wrong turns apart from right and wrong answers',()=>{
  const g:Labeled[]=['a','b','c','d','e'].map(id=>({id,yes:id==='e'?{}:{ask:[1]},...(id==='d'?{yes:{},unsure:['ask' as Cue]}:{})}));
  const reading=(turns:number[],unknown?:Cue[])=>({answer:{reading:{clientShare:0,turns:9,longestAgentRun:0,findings:turns.length?[{key:'ask' as Cue,turns}]:[],unknown}}});
  const r=evaluate(g,new Map<string,Run>([['a',{...reading([5]),ms:2000,usd:.01}],['b',reading([],['ask'])],['c',{answer:{skipped:true,reason:'timeout'},ms:9000}],['d',reading([1])],['e',reading([1])]]),'labeled calls');
  expect(r.scores.find(s=>s.key==='ask')).toMatchObject({tp:1,fp:1,tn:0,fn:0,unknown:1,unsure:1,miscited:1,status:'more_examples'});
  expect(r).toMatchObject({calls:5,scored:4,excluded:{timeout:1},usd:.01,ms:11000,slowest:9000});
  expect(table(r)).not.toMatch(/\ba\b.*Agent:/);
});
it('measures the length rule against calls people marked complete or not',()=>{
  const ok:Run={answer:{reading:{clientShare:0,turns:1,longestAgentRun:0,findings:[]}}},skip=(reason:'incomplete'|'coverage'|'speakers'):Run=>({answer:{skipped:true,reason}});
  const g:Labeled[]=[true,true,false,false,undefined].map((complete,i)=>({id:String(i),yes:{},complete}));
  const r=evaluate(g,new Map([['0',ok],['1',skip('coverage')],['2',skip('incomplete')],['3',ok],['4',ok]]),'labeled calls');
  expect(r.coverage).toEqual({completeKept:1,completeSkipped:1,partialKept:1,partialSkipped:1});
  expect(table(r)).toContain('wrongly skipped 1');
});
it('calls a behavior ready only on enough hand-labeled calls that clear every bar',()=>{
  const make=(tp:number,fn:number,fp:number,tn:number,source:'made-up'|'labeled calls'='labeled calls')=>{
    const kinds=[...Array(tp).fill([1,1]),...Array(fn).fill([1,0]),...Array(fp).fill([0,1]),...Array(tn).fill([0,0])] as number[][];
    return evaluate(kinds.map(([y],i)=>({id:String(i),yes:y?{ask:[1]}:{}})),new Map(kinds.map(([,g],i)=>[String(i),{answer:{reading:{clientShare:0,turns:1,longestAgentRun:0,findings:g?[{key:'ask' as Cue,turns:[1]}]:[]}}}])),source).scores.find(s=>s.key==='ask')!.status;
  };
  expect(make(18,2,2,30)).toBe('ready');
  expect(make(18,2,2,30,'made-up')).toBe('more_examples');
  expect(make(15,5,0,30)).toBe('needs_work');
  expect(make(20,0,6,30)).toBe('needs_work');
  expect(make(5,0,0,45)).toBe('more_examples');
  expect(GATE).toMatchObject({precision:.85,recall:.8,yes:20,no:20});
  expect(rate(5,5).lo).toBeLessThan(.6);
});
it('never scores what nobody labeled, and says when a behavior has no example or already cannot pass',()=>{
  const read=(on:boolean):Run=>({answer:{reading:{clientShare:0,turns:1,longestAgentRun:0,findings:on?[{key:'ask',turns:[1]},{key:'repeat',turns:[1]},{key:'hold',turns:[1]}]:[]}}});
  const g:Labeled[]=Array.from({length:12},(_,i)=>({id:String(i),yes:i<6?{ask:[]}:{},unlabeled:cues.map(c=>c[0]).filter(k=>k!=='ask'&&k!=='hold')}));
  const r=evaluate(g,new Map(g.map((x,i)=>[x.id,read(i>=6)])),'labeled calls'),by=(k:Cue)=>r.scores.find(s=>s.key===k)!;
  expect(by('ask')).toMatchObject({tp:0,fn:6,fp:6,status:'needs_work'});
  expect(by('repeat')).toMatchObject({unlabeled:12,tp:0,fp:0,status:'insufficient',precision:{value:null}});
  expect(by('hold')).toMatchObject({fp:6,status:'insufficient'});
  const ok=evaluate(g,new Map(g.map((x,i)=>[x.id,read(i<6)])),'labeled calls').scores.find(s=>s.key==='ask')!;
  expect(ok).toMatchObject({tp:6,cited:0,miscited:0,status:'more_examples'});
});
const file=process.env.SHOW_VALIDATE;
it.skipIf(!file)('scores a private run',()=>{
  const {gold,runs}=JSON.parse(readFileSync(file!,'utf8')) as {gold:Labeled[];runs:[string,Run][]};
  writeFileSync(file!.replace(/(\.json)?$/,'-report.md'),table(evaluate(gold,new Map(runs),'labeled calls')));
});
