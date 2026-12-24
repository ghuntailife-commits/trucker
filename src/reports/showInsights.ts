import type {Sample} from './showPatterns';

// Each signal defines the speakers required for an auditable finding.
/** What the person agreed to, sent with each request. Change it when the consent wording changes. */
export const REVIEW_CONSENT='show-review-1';
/** Agreeing to pay again for one call. Separate from the consent above, and good for one request. No screen sends it yet. */
export const RETRY_CONSENT='show-review-again-1';

// A = agent, C = client, AC = both. The content checks for each one are in src/coach/showAnalysis.ts.
export const cues = [
  ['ask','Commitment','Agent checks attendance','Agent asks directly whether the client will attend, beyond choosing or agreeing to a time.','A'],
  ['promise','Commitment','Client explicitly commits','Client says they will attend, such as "I\'ll be there" or "you can count on me". A bare yes, okay or thanks is insufficient.','C'],
  ['repeat','Commitment','Client repeats the time','After a slot is proposed or booked, the client says that same day and time back in their own turn. Cite the slot, then the client turn. Exclude a client first proposing a time, a bare yes, an agent saying it, and a different day or hour.','AC'],
  ['hold','Commitment','Client reserves the slot','Client says they wrote it down, set a reminder or blocked a calendar.','C'],
  ['hesitant','Commitment','Tentative acceptance','Client qualifies acceptance with uncertainty, such as "I think so" or "unless I get called in".','C'],
  ['offer','Scheduling','Agent offers a time','Agent proposes one or more specific times before the slot is agreed.','A'],
  ['choice','Scheduling','Client chooses a slot','Agent offers two or more options and the client picks one. Cite the options and the pick.','AC'],
  ['agree','Scheduling','Client accepts a proposed time','Agent proposes one time and the client accepts it. A plain yes counts here and nowhere else. Cite both turns.','AC'],
  ['confirm','Scheduling','Agent repeats the agreed time','After the client has accepted, the agent says the agreed time again. Cite the client acceptance, then the agent turn.','AC'],
  ['flexible','Scheduling','Agent offers flexibility','Agent offers to work around the client, such as another day, early, late or a break.','A'],
  ['urgency','Scheduling','Reason to meet soon','Agent gives a reason to meet now rather than later.','A'],
  ['availability','Scheduling','Availability checked','Agent checks for competing obligations and gets a substantive reply.','AC'],
  ['conflict','Scheduling','Possible conflict raised','Client identifies a practical barrier such as a shift, travel or child care.','C'],
  ['solved','Scheduling','Barrier resolved','After a barrier is raised, the client explicitly accepts a concrete way around it. Cite the workaround and the acceptance.','AC'],
  ['partner','Scheduling','Partner attendance settled','Agent and client agree whether and how a spouse or partner will attend.','AC'],
  ['decider','Scheduling','Decision maker identified','Agent and client establish who makes these decisions, separately from who will attend.','AC'],
  ['duration','Scheduling','Meeting length explained','Agent gives the expected duration of the upcoming meeting.','A'],
  ['link','Scheduling','Joining steps verified','Agent explains how to join and the client demonstrates understanding or confirms access.','AC'],
  ['rapport','Conversation','Two-way rapport','Personal exchange beyond greetings, with a follow-up tied to what the client said.','AC'],
  ['reflect','Conversation','Agent reflects a detail','Agent uses a specific client statement to personalize what they say next. Cite the client statement first.','AC'],
  ['followup','Conversation','Personalized follow-up question','Agent asks a question that depends on something specific the client just said. Cite the client statement first.','AC'],
  ['question','Conversation','Client asks about value','Client asks a substantive benefit question, excluding logistics.','C'],
  ['reason','Conversation','Client gives a reason to attend','Client expresses in their own words why the meeting is worthwhile.','C'],
  ['purpose','Benefits','Purpose explained','Agent explains what the client will accomplish in the meeting.','A'],
  ['example','Benefits','Concrete benefit example','Agent explains how a specific benefit would be used, beyond naming it.','A'],
  ['tailored','Benefits','Benefit tied to a need','Agent links a benefit to a need the client actually expressed. Cite the client statement first.','AC'],
  ['detail','Benefits','Detailed benefit walkthrough','Agent explains multiple mechanics, restrictions, amounts or steps for one benefit.','A'],
  ['recap','Close','Final recap','Agent restates the time and the next step together near the end.','A'],
  ['text','Close','Confirmation plan agreed','Agent explains the confirmation text and client agrees to reply.','AC'],
  ['backup','Close','Rescheduling instructions','Agent says how or when to notify them if the client cannot attend.','A'],
  ['fallback','Close','Backup time agreed','Agent and client settle a specific second time in case the first one falls through.','AC']
] as const;
export type Cue=typeof cues[number][0];
export type Finding={key:Cue;turns:number[]};
export const skipLabels={
  scope:'Truckers booking could not be verified',unavailable:'Call unavailable', short:'Too few turns', long:'Transcript too long', speakers:'Missing speaker',
  no_tool:'No tool call', multiple:'Multiple tool calls', truncated:'Response cut short',
  unusable:'Marked unusable', invalid:'Invalid response', citation:'No valid citations',
  incomplete:'Transcript incomplete', coverage:'Too few words for the call length to judge', unmatched:'Could not match one call to this booking',
  moved:'Contact or number no longer on this agent’s Truckers list', changed:'Transcript changed since it was reviewed', older:'Already reviewed under earlier instructions',
  unanswered:'No answer came back, may have been charged', timeout:'Timed out', provider:'AI service unavailable', busy:'Already being reviewed', attempts:'Try again tomorrow'
};
export type SkipReason=keyof typeof skipLabels;
export type Reading={/** paid for, but could not be saved */unsaved?:true;dropped?:number;unknown?:Cue[];findings:Finding[];clientShare:number;turns:number;longestAgentRun:number;/** times the speaker changed */exchanges?:number;/** no call length to check the transcript against */unmeasured?:true;/** seconds in the longest long stretch with no words: a hold or silence, or words that were never written down */gap?:number};
/** A fingerprint of the exact lines. Turn numbers saved for one set of lines are only good for the same set. */
export function revisionOf(lines:string[]){
  let a=0xdeadbeef,b=0x41c6ce57;
  const s=lines.join('\n');
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);
  b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
  return lines.length+'-'+(b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0');
}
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
  let a=0,c=0,run=0,longestAgentRun=0,exchanges=0;
  lines.forEach((l,i)=>{if(i&&l.startsWith('Agent:')!==lines[i-1].startsWith('Agent:'))exchanges++});
  for(const l of lines){
    const count=l.split(/\s+/).length-1;
    if(l.startsWith('Agent:')){a+=count;run+=count;longestAgentRun=Math.max(longestAgentRun,run)}
    else{c+=count;run=0}
  }
  return {clientShare:c/Math.max(1,a+c),turns:lines.length,longestAgentRun,exchanges};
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
