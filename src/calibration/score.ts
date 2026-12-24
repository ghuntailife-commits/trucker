// AI Calibration scoring: a person's judgment of a call against what the AI said about it. Pure, no transcripts, no
// network. The gate is the one Show Patterns already uses, unchanged.
import { rate,type Rate } from '../coach/showValidation';
import { cues,type Cue } from '../reports/showInsights';

/** What a person can say about one behavior on one call. Only yes and no can be scored. */
export type Answer='yes'|'no'|'unsure'|'insufficient'|'na';
export type Mode='blind'|'assisted';
export type Prediction={state:'yes'|'no'|'unknown';turns:number[]};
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
  /** real examples and counterexamples, whatever the AI said */yes:number;no:number;/** the same, only where the AI gave an answer. The gate counts these */judgedYes:number;judgedNo:number;precision:Rate;recall:Rate;/** real ones caught when an unknown counts as not caught */caught:Rate;f1:number|null;unknownRate:Rate;evidence:Rate;agreement:Rate};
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

export const behavior=(key:Cue)=>{const c=cues.find(x=>x[0]===key)!;return {key,group:c[1],name:c[2],definition:c[3]}};
/** Minutes for a batch. A guess until real sessions are timed. */
export const minutes=(calls:number,behaviors:number,mode:Mode='blind')=>Math.max(1,Math.round(calls*(mode==='blind'?1.2+.2*behaviors:.5+.12*behaviors)));
