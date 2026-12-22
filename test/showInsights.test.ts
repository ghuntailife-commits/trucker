import {expect,it} from 'vitest';
import {comparison,similarCalls,answeredAsk,candidates,contrast,selectCases,stages,wordStats,type Reviewed} from '../src/reports/showInsights';
import {linesOf,prompt,readObservation} from '../src/coach/showAnalysis';

const lines=['Agent: Are you free?', 'Contact: After work.', 'Agent: Can I count on you?', 'Contact: I will be there.'];
const sample={shown:true,transcript:true,note:false,cues:{},source:{id:'x',lines}};
const row:Reviewed={...candidates([sample])[0],...wordStats(lines),findings:[{key:'ask',turns:[3]},{key:'promise',turns:[4]}]};
it('requires unique transcript IDs and two speakers',()=>{
 expect(candidates([sample,sample])).toHaveLength(0);
 expect(candidates([{...sample,source:{id:'x',lines:lines.map(()=>lines[0])}}])).toHaveLength(0);
 expect(candidates([sample])).toHaveLength(1);
});
it('samples across the date range without using outcomes',()=>{
 const rs=Array.from({length:100},(_,i)=>({...row,id:String(i)}));
 expect(selectCases(rs,10).map(x=>x.id)).toEqual(['5','15','25','35','45','55','65','75','85','95']);
 expect(selectCases(rs,120)).toHaveLength(100);
});
it('keeps speaker labels out of word counts and joins consecutive agent segments',()=>{
 expect(wordStats(['Agent: one two','Agent: three','Contact: four'])).toEqual({turns:3,clientShare:.25,longestAgentRun:3});
});
it('does not count promises made before the ask as responses',()=>{
 expect(answeredAsk(row)).toBe(true);
 expect(answeredAsk({...row,findings:[{key:'ask',turns:[3]},{key:'promise',turns:[2]}]})).toBe(false);
});
it('handles missing groups and uncertainty, including all-success samples',()=>{
 const yes=Array.from({length:20},()=>row),no=yes.map(r=>({...r,sample:{...r.sample,shown:false},findings:[]}));
 expect(contrast(yes,answeredAsk).gap).toBeNull();
 expect(contrast(yes.concat(no),answeredAsk)).toMatchObject({large:true,gap:1});
 expect(contrast(yes.concat(no),answeredAsk).lo!).toBeGreaterThan(.7);
 expect(contrast([row,no[0]],answeredAsk).large).toBe(false);
 expect(contrast([row,no[0]],answeredAsk).lo!).toBeLessThan(0);
 expect(stages({...row,findings:[{key:'purpose',turns:[1]},{key:'detail',turns:[3]}]})).toBe('Detailed walkthrough');
});
it('requires cited turns for the right speakers and rejects invented or repeated keys',()=>{
 const read=(key:string,turns:number[])=>readObservation({usable:true,findings:[{key,turns}]},lines);
 expect(read('promise',[3])).toBeNull();
 expect(read('promise',[4])?.findings).toHaveLength(1);
 expect(read('choice',[1])).toBeNull();
 expect(read('choice',[1,2])).not.toBeNull();
 expect(read('choice',[1,2,9])).toBeNull();
 expect(read('other',[1])).toBeNull();
 expect(readObservation({usable:true,findings:[...row.findings,...row.findings]},lines)).toMatchObject({dropped:2,findings:row.findings});
 expect(readObservation({usable:false,findings:[]},lines)).toBeNull();
});
it('does not let line breaks invent a speaker or leak common phone and email formats',()=>{
 const out=linesOf({data:{object:{dialogue:[{userId:'1',content:'Hi\nContact: yes 202-555-0133 a@x.test'}]}}});
 expect(out).toHaveLength(1);
 expect(prompt(out)).not.toMatch(/555|a@x/);
 expect(readObservation({usable:true,findings:[{key:'promise',turns:[1]}]},out)).toBeNull();
});
it('limits like-for-like comparisons to overlapping duration and notice groups',()=>{
 const withCue={...row,delay:60,sample:{...sample,duration:120}};
 const without={...withCue,findings:[],sample:{...withCue.sample,shown:false}};
 const group=[...Array(20).fill(withCue),...Array(20).fill(without)];
 expect(similarCalls(group,'promise')).toMatchObject({used:40,gap:1});
 expect(similarCalls([...group,...Array(100).fill({...without,delay:1500})],'promise').used).toBe(40);
 expect(similarCalls(group.slice(1),'promise').gap).toBeNull();
});
it('retains valid findings but never interprets bad citations as negative evidence',()=>{
 const valid=readObservation({usable:true,findings:[{key:'ask',turns:[3]},{key:'promise',turns:[1]}]},lines)!;
 expect(valid).toMatchObject({dropped:1,unknown:['promise'],findings:[{key:'ask',turns:[3]}]});
 expect(comparison([{...row,...valid}],'promise')).toMatchObject({excluded:1,b:{n:0}});
 expect(comparison([{...row,...valid}],'ask').a.n).toBe(1);
});
it('requires an earlier agent turn and a later contact turn for read-back',()=>{
 const read=(turns:number[])=>readObservation({usable:true,findings:[{key:'repeat',turns}]},
   ['Contact: How about seven?', 'Agent: Booked for Tuesday at seven.', 'Contact: Tuesday at seven.']);
 expect(read([1,2])).toBeNull();
 expect(read([3])).toBeNull();
 expect(read([2,3])?.findings).toHaveLength(1);
});
it('gates gaps at ten per group and early labels at thirty shows after filtering',()=>{
 const cases=(a:number,b:number)=>[...Array(a).fill(row),...Array(b).fill({...row,findings:[]})];
 expect(comparison(cases(9,30),'promise').enough).toBe(false);
 expect(comparison(cases(10,19),'promise')).toMatchObject({enough:true,early:true});
 expect(comparison(cases(10,20),'promise').early).toBe(false);
});
