// Scores AI conversation reviews against calls people labeled by hand. Pure. Used by test/showValidation.test.ts for the
// made-up calls, and by an authorized local run for real ones. Real labels, transcripts and answers never go in the repo.
import { cues,type Cue,type Reading,type SkipReason } from '../reports/showInsights';

/** Every behavior is either in yes (with the turns that show it, or [] when the turns weren't labeled), in unsure (people couldn't decide), in unlabeled, or absent. */
export type Labeled={id:string;yes:Partial<Record<Cue,number[]>>;unsure?:Cue[];/** behaviors nobody labeled on this call. Never scored */unlabeled?:Cue[];/** does the transcript hold the whole call? checks the length rule in showCall */complete?:boolean};
export type Answer={reading:Reading}|{skipped:true;reason:SkipReason};
export type Run={answer:Answer;ms?:number;usd?:number};
export type Rate={value:number|null;lo:number;hi:number};
export type Score={key:Cue;tp:number;fp:number;tn:number;fn:number;unknown:number;unsure:number;unlabeled:number;/** right behavior, wrong turns, out of the ones with labeled turns */miscited:number;cited:number;
  precision:Rate;recall:Rate;f1:number|null;/** needs_work also when the labels so far already rule out reaching the bar. insufficient: no labeled example of it at all */status:'ready'|'more_examples'|'needs_work'|'insufficient'};
export type Report={source:'made-up'|'labeled calls';calls:number;scored:number;excluded:Record<string,number>;/** calls a person marked complete or not, against what the length rule did */coverage:{completeKept:number;completeSkipped:number;partialKept:number;partialSkipped:number};scores:Score[];usd:number|null;ms:number|null;slowest:number|null};

/** What a behavior must reach before it may be used for coaching. George's read-back targets (2026-12-22), applied to all.
 *  Fixed before any run. Don't lower them to make a run pass. */
export const GATE={precision:.85,recall:.8,yes:20,no:20,unknown:.2,miscited:.1};

export function rate(k:number,n:number):Rate{
  if(!n)return {value:null,lo:0,hi:1};
  const p=k/n,z=1.96,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
  return {value:p,lo:Math.max(0,c-h),hi:Math.min(1,c+h)};
}
export function evaluate(gold:Labeled[],runs:Map<string,Run>,source:Report['source']):Report{
  const excluded:Record<string,number>={},scored:{g:Labeled;r:Reading}[]=[];
  for(const g of gold){
    const a=runs.get(g.id)?.answer;
    if(!a){excluded['no answer']=(excluded['no answer']??0)+1;continue}
    if('skipped' in a){excluded[a.reason]=(excluded[a.reason]??0)+1;continue}
    scored.push({g,r:a.reading});
  }
  const scores=cues.map(([key]):Score=>{
    const s={tp:0,fp:0,tn:0,fn:0,unknown:0,unsure:0,unlabeled:0,miscited:0,cited:0};
    for(const {g,r} of scored){
      if(g.unlabeled?.includes(key)){s.unlabeled++;continue}
      if(g.unsure?.includes(key)){s.unsure++;continue}
      if(r.unknown?.includes(key)){s.unknown++;continue}
      const want=g.yes[key],got=r.findings.find(f=>f.key===key);
      if(want&&got){s.tp++;if(want.length)s.cited++;if(want.length&&!got.turns.some(t=>want.includes(t)))s.miscited++}
      else if(want)s.fn++;
      else if(got)s.fp++;
      else s.tn++;
    }
    const precision=rate(s.tp,s.tp+s.fp),recall=rate(s.tp,s.tp+s.fn),judged=s.tp+s.fp+s.tn+s.fn;
    const f1=precision.value==null||recall.value==null?null:precision.value+recall.value?2*precision.value*recall.value/(precision.value+recall.value):0;
    const enough=source==='labeled calls'&&s.tp+s.fn>=GATE.yes&&s.tn+s.fp>=GATE.no;
    const good=(precision.value??0)>=GATE.precision&&(recall.value??0)>=GATE.recall&&s.unknown<=GATE.unknown*(judged+s.unknown)&&s.cited===s.tp&&s.miscited<=GATE.miscited*s.tp;
    const labeled=source==='labeled calls',hopeless=labeled&&(precision.hi<GATE.precision||recall.hi<GATE.recall);
    return {key,...s,precision,recall,f1,status:labeled&&!(s.tp+s.fn)?'insufficient':hopeless?'needs_work':!enough?'more_examples':good?'ready':'needs_work'};
  });
  const coverage={completeKept:0,completeSkipped:0,partialKept:0,partialSkipped:0};
  for(const g of gold){
    const a=runs.get(g.id)?.answer;
    if(!a||g.complete==null)continue;
    const skipped='skipped' in a&&(a.reason==='incomplete'||a.reason==='coverage');
    coverage[g.complete?skipped?'completeSkipped':'completeKept':skipped?'partialSkipped':'partialKept']++;
  }
  const all=[...runs.values()],ms=all.flatMap(r=>r.ms==null?[]:[r.ms]),usd=all.flatMap(r=>r.usd==null?[]:[r.usd]);
  return {source,calls:gold.length,scored:scored.length,excluded,coverage,scores,
    usd:usd.length?usd.reduce((a,b)=>a+b,0):null,ms:ms.length?ms.reduce((a,b)=>a+b,0):null,slowest:ms.length?Math.max(...ms):null};
}
const p=(r:Rate)=>r.value==null?'none':`${Math.round(r.value*100)}% (${Math.round(r.lo*100)}-${Math.round(r.hi*100)})`;
/** Totals only: no call ids, no words from a call. */
export function table(r:Report){
  const skipped=Object.entries(r.excluded).map(([k,n])=>`${k} ${n}`).join(', ')||'none';
  return [`Source: ${r.source}. Calls ${r.calls}, scored ${r.scored}, excluded: ${skipped}.`,
    `Cost: ${r.usd==null?'not measured':'$'+r.usd.toFixed(2)}. Time: ${r.ms==null?'not measured':Math.round(r.ms/1000)+' s, slowest '+Math.round(r.slowest!/1000)+' s'}.`,
    `Length check: complete calls kept ${r.coverage.completeKept}, wrongly skipped ${r.coverage.completeSkipped}; partial calls skipped ${r.coverage.partialSkipped}, wrongly kept ${r.coverage.partialKept}.`,'',
    '| Behavior | TP | FP | TN | FN | Precision (95%) | Recall (95%) | F1 | Unknown | Unsure | No label | Wrong turns | Status |','|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...r.scores.map(s=>`| ${cues.find(c=>c[0]===s.key)![2]} | ${s.tp} | ${s.fp} | ${s.tn} | ${s.fn} | ${p(s.precision)} | ${p(s.recall)} | ${s.f1==null?'none':s.f1.toFixed(2)} | ${s.unknown} | ${s.unsure} | ${s.unlabeled} | ${s.cited?s.miscited+' of '+s.cited:'not labeled'} | ${s.status} |`)].join('\n');
}
