import type {Sample} from './showPatterns';

// Each signal defines the speakers required for an auditable finding.
export const cues = [
  ['ask','Commitment','Agent checks attendance','Asks directly whether the client can attend, beyond choosing a time.','A'],
  ['promise','Commitment','Client explicitly commits','Client says they will attend. A polite acknowledgment alone is insufficient.','C'],
  ['repeat','Commitment','Client repeats the time','After the slot is agreed, the client says back the exact booked day and time. Cite the agreed slot and the later client read-back. Exclude offers, choices, generic agreement, agent recaps and the same hour on a different day.','AC'],
  ['hold','Commitment','Client reserves the slot','Client says they set a reminder, wrote it down or blocked a calendar.','C'],
  ['hesitant','Commitment','Tentative acceptance','Client qualifies acceptance with uncertainty, such as depending on work.','C'],
  ['choice','Scheduling','Client chooses a slot','Agent offers options and the client selects one.','AC'],
  ['availability','Scheduling','Availability checked','Agent checks for competing obligations and gets a substantive reply.','AC'],
  ['conflict','Scheduling','Possible conflict raised','Client identifies a practical barrier such as a shift, travel or child care.','C'],
  ['solved','Scheduling','Barrier resolved','Agent offers a concrete workaround and client explicitly accepts it.','AC'],
  ['partner','Scheduling','Partner attendance settled','Agent and client agree whether and how another decision maker can attend.','AC'],
  ['duration','Scheduling','Meeting length explained','Agent gives the expected duration of the upcoming meeting.','A'],
  ['link','Scheduling','Joining steps verified','Agent explains how to join and the client demonstrates understanding or confirms access.','AC'],
  ['rapport','Conversation','Two-way rapport','Personal exchange beyond greetings, with a follow-up tied to what the client said.','AC'],
  ['reflect','Conversation','Agent reflects a detail','Agent uses a specific client statement to personalize the next question or response.','AC'],
  ['question','Conversation','Client asks about value','Client asks a substantive benefit question, excluding logistics.','C'],
  ['reason','Conversation','Client gives a reason to attend','Client expresses in their own words why the meeting is worthwhile.','C'],
  ['purpose','Benefits','Purpose explained','Agent explains what the client will accomplish in the meeting.','A'],
  ['example','Benefits','Concrete benefit example','Agent explains how a specific benefit would be used, beyond naming it.','A'],
  ['tailored','Benefits','Benefit tied to a need','Agent links a benefit to a need the client actually expressed.','AC'],
  ['detail','Benefits','Detailed benefit walkthrough','Agent explains multiple mechanics, restrictions, amounts or steps for one benefit.','A'],
  ['recap','Close','Final recap','Agent restates time and next step together near the end.','A'],
  ['text','Close','Confirmation plan agreed','Agent explains the confirmation text and client agrees to reply.','AC'],
  ['backup','Close','Rescheduling plan','Agent says how or when to notify them if the client cannot attend.','A']
] as const;
export type Cue=typeof cues[number][0];
export type Finding={key:Cue;turns:number[]};
export const skipLabels={
  scope:'Truckers booking could not be verified',unavailable:'Call unavailable', short:'Too few turns', long:'Transcript too long', speakers:'Missing speaker',
  no_tool:'No tool call', multiple:'Multiple tool calls', truncated:'Response cut short',
  unusable:'Marked unusable', invalid:'Invalid response', citation:'No valid citations'
};
export type SkipReason=keyof typeof skipLabels;
export type Reading={dropped?:number;unknown?:Cue[];findings:Finding[];clientShare:number;turns:number;longestAgentRun:number};
export type Case={id:string;lines:string[];sample:Sample;delay?:number;contact?:string};
export type Reviewed=Case & Reading;

export function candidates(samples:Sample[]):Case[]{
  const counts=new Map<string,number>();
  for(const row of samples)if(row.source)counts.set(row.source.id,(counts.get(row.source.id)??0)+1);
  return samples.flatMap(sample=>{
    const s=sample.source;
    if(!s||counts.get(s.id)!==1)return [];
    const lines=s.lines;
    if(lines.length<4||!lines.some(l=>l.startsWith('Agent:'))||!lines.some(l=>l.startsWith('Contact:')))return [];
    return [{sample,id:s.id,lines,delay:s.delay,contact:s.contact}];
  });
}

// Evenly spaced across the chronological cohort. Never select by outcome.
export function selectCases(rows:Case[],limit:number){
  if(rows.length<=limit)return rows;
  return Array.from({length:limit},(_,i)=>rows[Math.floor((i+.5)*rows.length/limit)]);
}

export function summary(rs:Reviewed[]){
  const n=rs.length, yes=rs.filter(r=>r.sample.shown).length;
  if(!n)return {n,yes,rate:null,lo:0,hi:1};
  const p=yes/n,z=1.96,d=1+z*z/n;
  const center=(p+z*z/(2*n))/d,half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
  return {n,yes,rate:p,lo:Math.max(0,center-half),hi:Math.min(1,center+half)};
}
export function has(r:Reviewed,key:Cue){return r.findings.some(f=>f.key===key)}
export function contrast(rs:Reviewed[],test:(r:Reviewed)=>boolean){
  const a=summary(rs.filter(test)),b=summary(rs.filter(r=>!test(r)));
  if(a.rate==null||b.rate==null)return {a,b,gap:null,lo:null,hi:null,large:false};
  const gap=a.rate-b.rate;
  // Newcombe difference interval from two Wilson score intervals.
  const lo=gap-Math.hypot(a.rate-a.lo,b.hi-b.rate),hi=gap+Math.hypot(a.hi-a.rate,b.rate-b.lo);
  return {a,b,gap,lo,hi,large:a.n>=20&&b.n>=20};
}
export function known(r:Reviewed,...keys:Cue[]){
  return !keys.some(k=>r.unknown?.includes(k));
}
export function comparison(rows:Reviewed[],cue:Cue){
  const valid=rows.filter(r=>known(r,cue));
  const stats=contrast(valid,r=>has(r,cue));
  const enough=Math.min(stats.a.n,stats.b.n)>=10;
  return {...stats,enough,early:stats.a.yes+stats.b.yes<30,excluded:rows.length-valid.length};
}
export function stages(r:Reviewed){
  return has(r,'detail')?'Detailed walkthrough':has(r,'tailored')?'Personalized example':has(r,'example')?'Concrete example':has(r,'purpose')?'Purpose only':'No explanation detected';
}
export function wordStats(lines:string[]){
  let a=0,c=0,run=0,longestAgentRun=0;
  for(const l of lines){
    const count=l.split(/\s+/).length-1;
    if(l.startsWith('Agent:')){a+=count;run+=count;longestAgentRun=Math.max(longestAgentRun,run)}
    else{c+=count;run=0}
  }
  return {clientShare:c/Math.max(1,a+c),turns:lines.length,longestAgentRun};
}

export function answeredAsk(r:Reviewed){
  const ask=r.findings.find(f=>f.key==='ask');
  const answer=r.findings.find(f=>f.key==='promise');
  if(!ask||!answer)return false;
  return ask.turns.some(i=>r.lines[i-1]?.startsWith('Agent:')&&answer.turns.some(j=>
    j>i&&j<=i+4&&r.lines[j-1]?.startsWith('Contact:')));
}

// Compare only overlapping strata. Weight each stratum by the smaller arm
// so a large one-sided group cannot dominate a result.
export function similarCalls(rows:Reviewed[],cue:Cue){
  const strata=new Map<string,Reviewed[]>();
  for(const row of rows){
    const seconds=row.sample.duration;
    if(!known(row,cue)||row.delay==null||seconds==null)continue;
    const key=(row.delay<1440?'short':'long')+(seconds<180?'brief':'extended');
    if(!strata.has(key))strata.set(key,[]);
    strata.get(key)!.push(row);
  }
  let weight=0,sum=0,used=0;
  for(const group of strata.values()){
    const c=contrast(group,r=>has(r,cue)),n=Math.min(c.a.n,c.b.n);
    if(n<5||c.gap==null)continue;
    weight+=n;sum+=n*c.gap;used+=group.length;
  }
  return {gap:weight>=20?sum/weight:null,used,weight};
}
