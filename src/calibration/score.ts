// AI Calibration scoring: a person's judgment of a call against what the AI said about it. Pure, no transcripts, no
// network. The gate is the one Show Patterns already uses. Anything stricter here is proposed, not approved.
import { GATE,rate,type Rate } from '../coach/showValidation';
import { cues,type Cue } from '../reports/showInsights';

/** What a person can say about one behavior on one call. Only yes and no can be scored. */
export type Answer='yes'|'no'|'unsure'|'insufficient'|'na';
export type Mode='blind'|'assisted';
/** holdout: the official check (holdout.ts). random: practice on a fair sample. targeted: picked to find examples, so its
 *  rates don't describe normal calls. Only a finished holdout counts toward a standing. */
export type Pick='holdout'|'random'|'targeted';
export type Prediction={state:'yes'|'no'|'unknown';turns:number[]};
/** Append-only. A change of mind after the reveal is a new row with phase 'revised'. Nothing is overwritten. */
export type Review={call:string;behavior:Cue;answer:Answer;turns:number[];mode:Mode;pick:Pick;phase:'initial'|'revised';at:number;why?:Why;note?:string};
export const WHY=['Misunderstood intent','Wrong speaker','Wrong appointment time','Counteroffer taken as a yes','Missed the context','Wrong lines cited','Transcript is unclear','Definition needs work','Other'] as const;
export type Why=typeof WHY[number];

export type Verdict='correct'|'evidence'|'false'|'missed'|'negative'|'unknown'|'excluded';
export const VERDICT:Record<Verdict,{label:string;plain:string}>={
  correct:{label:'Correct',plain:'You and the AI both saw it, on the same lines.'},
  evidence:{label:'Wrong evidence',plain:'It did happen, but the AI pointed to the wrong lines.'},
  false:{label:'False positive',plain:'The AI said it happened. You said it didn’t.'},
  missed:{label:'Missed',plain:'It happened and the AI said it didn’t.'},
  negative:{label:'Correct no',plain:'You both said it didn’t happen.'},
  unknown:{label:'AI unknown',plain:'The AI couldn’t tell.'},
  excluded:{label:'Not scored',plain:'You weren’t able to say yes or no, so this doesn’t count either way.'}
};
/** Worked out, never asked: the person only judges the call. */
export function verdict(mine:{answer:Answer;turns:number[]},ai:Prediction):Verdict{
  if(mine.answer!=='yes'&&mine.answer!=='no')return 'excluded';
  if(ai.state==='unknown')return 'unknown';
  if(mine.answer==='no')return ai.state==='yes'?'false':'negative';
  if(ai.state==='no')return 'missed';
  return mine.turns.length&&!ai.turns.some(t=>mine.turns.includes(t))?'evidence':'correct';
}
export type Tally={reviewed:number;tp:number;fp:number;tn:number;fn:number;unknown:number;/** the person said yes and the AI couldn't tell */unknownYes:number;excluded:number;cited:number;miscited:number;
  /** real examples and counterexamples, whatever the AI said */yes:number;no:number;/** the same, only where the AI gave an answer. The gates count these */judgedYes:number;judgedNo:number;precision:Rate;recall:Rate;/** real ones caught when an unknown counts as not caught */caught:Rate;f1:number|null;unknownRate:Rate;evidence:Rate;agreement:Rate};
export type Pair={mine:{answer:Answer;turns:number[]};ai:Prediction};
export function tally(rows:Pair[]):Tally{
  const t={reviewed:rows.length,tp:0,fp:0,tn:0,fn:0,unknown:0,unknownYes:0,excluded:0,cited:0,miscited:0,yes:0,no:0};
  for(const {mine,ai} of rows){
    const v=verdict(mine,ai);
    if(v==='excluded'){t.excluded++;continue}
    if(mine.answer==='yes')t.yes++;else t.no++;
    if(v==='unknown'){t.unknown++;if(mine.answer==='yes')t.unknownYes++}
    else if(v==='false')t.fp++;
    else if(v==='missed')t.fn++;
    else if(v==='negative')t.tn++;
    else{t.tp++;if(mine.turns.length){t.cited++;if(v==='evidence')t.miscited++}}
  }
  const precision=rate(t.tp,t.tp+t.fp),recall=rate(t.tp,t.tp+t.fn),judged=t.tp+t.fp+t.tn+t.fn;
  const p=precision.value,r=recall.value;
  return {...t,judgedYes:t.tp+t.fn,judgedNo:t.tn+t.fp,precision,recall,caught:rate(t.tp,t.yes),f1:p==null||r==null?null:p+r?2*p*r/(p+r):0,
    unknownRate:rate(t.unknown,judged+t.unknown),evidence:rate(t.cited-t.miscited,t.cited),agreement:rate(t.tp+t.tn,judged)};
}

/** Provisional second step after the existing gate, waiting on Codex's statistical review. The gate asks for a good score.
 *  This asks that the score isn't luck: 30 answered examples each way in an official check, with the low end of the 95%
 *  range still useful. The recall bar must also hold with every "couldn't tell" counted as a miss, or an AI could pass by
 *  staying quiet on the hard ones. */
export const PROPOSED={yes:30,no:30,precisionLow:.75,recallLow:.7};
export type Status='none'|'practice'|'few'|'work'|'validating'|'consider'|'approved'|'regressed';
export const STATUS:Record<Status,{label:string;next:string}>={
  none:{label:'Not evaluated',next:'No reviews yet.'},
  practice:{label:'Needs an official check',next:'Practice doesn’t count. This needs blind reviews of people nobody has looked at, all locked before anything is scored.'},
  few:{label:'Insufficient data',next:'Needs more examples the AI gave an answer on.'},
  work:{label:'Needs improvement',next:'The reviews so far already rule out passing.'},
  validating:{label:'Under validation',next:'Passes the current gate. Needs a larger official check to be sure it isn’t luck.'},
  consider:{label:'Ready for consideration',next:'Passes the proposed bar. Nothing turns on until you approve it.'},
  approved:{label:'Approved for use',next:'You approved this version.'},
  regressed:{label:'Regression detected',next:'The newer version does clearly worse on the same calls.'}
};
/** t must come from a finished official check, and the caller has to say so. Never reaches "approved" by itself. */
export function readiness(t:Tally,o:{official?:boolean;approved?:boolean;regressed?:boolean}={}):Status{
  if(o.regressed)return 'regressed';
  if(o.approved)return 'approved';
  if(!t.reviewed)return 'none';
  if(!o.official)return 'practice';
  if(t.precision.hi<GATE.precision||t.recall.hi<GATE.recall||t.unknownRate.lo>GATE.unknown)return 'work';
  // The same count as showValidation: a call the AI couldn't answer is not an example of it answering well.
  if(t.judgedYes<GATE.yes||t.judgedNo<GATE.no)return 'few';
  const passes=(t.precision.value??0)>=GATE.precision&&(t.recall.value??0)>=GATE.recall&&(t.unknownRate.value??1)<=GATE.unknown&&t.cited===t.tp&&t.miscited<=GATE.miscited*t.tp;
  if(!passes)return 'work';
  return t.judgedYes>=PROPOSED.yes&&t.judgedNo>=PROPOSED.no&&t.precision.lo>=PROPOSED.precisionLow&&t.recall.lo>=PROPOSED.recallLow&&t.caught.lo>=PROPOSED.recallLow?'consider':'validating';
}

/** lost: the AI used to get it right and now can't tell. unknown: it was wrong before and now can't tell. */
export type Change='improved'|'regressed'|'lost'|'unknown'|'same';
const right=(v:Verdict)=>v==='correct'||v==='negative';
/** One observation under two versions, judged by the same human answer. */
export function change(mine:Pair['mine'],before:Prediction,after:Prediction):Change|null{
  const a=verdict(mine,before),b=verdict(mine,after);
  if(a==='excluded')return null;
  if(b==='unknown'&&a!=='unknown')return right(a)?'lost':'unknown';
  return right(a)===right(b)?'same':right(b)?'improved':'regressed';
}
/** Chance of a split at least this uneven if neither version were better (exact sign test, two-sided). */
export function signTest(better:number,worse:number){
  const n=better+worse,k=Math.min(better,worse);
  if(!n)return 1;
  let c=1,sum=1;
  for(let i=1;i<=k;i++){c=c*(n-i+1)/i;sum+=c}
  return Math.min(1,2*sum/2**n);
}
export const clearlyWorse=(better:number,worse:number)=>worse>better&&signTest(better,worse)<.05;

/** Calls needed for enough answered examples each way, given the share of calls that give one of each. */
export const callsNeeded=(yesShare:number,noShare:number=1-yesShare)=>yesShare<=0||noShare<=0?Infinity:Math.ceil(Math.max(PROPOSED.yes/yesShare,PROPOSED.no/noShare));
export const behavior=(key:Cue)=>{const c=cues.find(x=>x[0]===key)!;return {key,group:c[1],name:c[2],definition:c[3]}};
/** Minutes for a batch. A guess until real sessions are timed. */
export const minutes=(calls:number,behaviors:number,mode:Mode='blind')=>Math.max(1,Math.round(calls*(mode==='blind'?1.2+.2*behaviors:.5+.12*behaviors)));
