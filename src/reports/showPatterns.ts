import type { Contact, LogEvent } from '../rules/types';
import {parseState} from '../contacts/states';
import { tagKind } from '../rules/tags';
import { digits10,phonesIn } from '../contacts/phones';
import { apptTimesInNotes } from '../calendar/events';
import { md, DAY_MS } from '../rules/time';
import { realBookings, type Range } from './results';
import { realPresentations } from './presented';

export interface Evidence {
  id:string; at:number; phone:string; type:'call'|'transcript'|'in'|'out';
  automatic?:boolean; call?:string; seconds?:number; text?:string; note?:string;
}
export interface Booking {
  logIndex?:number; contactId?:string; booked:number; resolved:number; shown:boolean; phone:string; start?:number; note:string;
}
const minute=60000;
export function truckerList(name:string){
  return /^truckers?$/i.test((name||'').trim())||!!parseState(name);
}
/** The numbers in one phone field, however it was typed. Falls back to the last ten digits, as the rest of the app reads it. */
export const numbersIn=(x:string)=>{const ns=phonesIn(x),d=digits10(x);return ns.length?ns:d.length===10?[d]:[]};
/** The same field, for someone who must stay out: also the number under an extension typed straight onto it. */
export const keepOut=(x:string)=>[...new Set([...numbersIn(x),...phonesIn(x,true)])];
/** Every number saved anywhere on a contact: main, backup, spouse, and for a POS household everyone on it, the numbers
 *  on its policies and its referrals. Numbers marked wrong still count, because they still tie a call to that household. */
export function numbersOf(c:Contact,read=numbersIn){
  const all=[c.phone,c.backup,c.spouse?.phone,
    ...(c.pos?.people??[]).flatMap(p=>(p.numbers??[]).map(n=>n.num)),
    ...(c.pos?.policies??[]).flatMap(p=>[p.home,p.mobile]),
    ...(c.pos?.service?.referrals??[]).map(r=>r.phone)];
  return [...new Set(all.flatMap(x=>read(x??'')))];
}
export const truckerContact=(c:Contact)=>truckerList(c.list)&&!c.pos;
const traces=new WeakMap<Contact,string[]>();
// "Policy number 202-555-0114" and "policy 2025550114" are policy numbers. Broken up like a phone number, it takes the word
// "number" to say so: "policy (202) 555-0114" may well be a phone. Labels that could mean a person ("ref", "member") don't count.
const LABEL='\\b(?:policy|pol|certificate|cert|claim|account|acct)\\b\\.?\\s*',NUMBER='(?:(?:numbers?|num|nos?|nbr|id)\\b\\.?|#)';
const LABELED=new RegExp(LABEL+'(?:'+NUMBER+'(?:\\s*(?:is|was))?\\s*[:#=-]*\\s*\\+?[a-z]{0,3}[\\s-]?\\(?\\d{3}\\)?[\\s./–-]{0,3}\\d{3}[\\s./–-]{0,3}\\d{4}|(?:'+NUMBER+')?\\s*[:#=-]*\\s*[a-z]{0,3}\\d{8,})(?!\\d)','gi');
const ID_FIELD=/^(?:id|assocOf|(?:policy|certificate|cert|claim|account|acct)[\s_]*(?:number|num|no|id|#)s?\.?)$/i;
// When something happened, as a plain number. A date in seconds has ten digits too. Written with breaks it is still read.
const WHEN=/(?:^|[a-z]_?)(?:At|_at|Time|_time|Timestamp|_timestamp|Date|_date|Until|_until)$|^(?:at|ts|time|timestamp|date|until|created|updated|modified)$/;
/** Every phone number written anywhere in a contact's record: numbers it had before, notes, referrals, and fields added
 *  later. Used for contacts that must stay out, where one number too many is safe and one too few is not. Record ids and
 *  policy numbers are not phone numbers, even with ten digits. */
export function traceNumbers(c:Contact){
  const had=traces.get(c);
  if(had)return had;
  const policies=new Set((c.pos?.policies??[]).flatMap(p=>[p.policyNumber,p.assocOf]).map(x=>String(x??'').replace(/\D/g,'')).filter(x=>x.length>=10));
  const out=new Set<string>();
  const walk=(v:unknown,key=''):void=>{
    if(typeof v==='string'||typeof v==='number'){
      if(ID_FIELD.test(key)||(WHEN.test(key)&&/^\s*\d+(?:\.\d+)?\s*$/.test(String(v))))return;
      // A policy number is saved without breaks, so "202-555-0114" still counts even if it matches one.
      const text=String(v).replace(/\s+/g,' ').replace(LABELED,' | ').replace(/\d{10,}/g,d=>policies.has(d)?'|':d);
      for(const n of phonesIn(text))out.add(n);
    }else if(Array.isArray(v))for(const x of v)walk(x,key);
    else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){walk(k);walk(x,k)}
  };
  walk(c);
  const all=[...new Set([...numbersOf(c,keepOut),...out])];
  traces.set(c,all);
  return all;
}
/** Who holds each number, across every list. A number is safe only when one Truckers contact holds it.
 *  The browser report and the AI review route both use this, so they can't drift apart. The server also passes in the
 *  team's other contacts outside Truckers lists, and numbers once worked from one (past), which an agent's own screen
 *  can't see. */
export function numberScope(log:LogEvent[],contacts:Contact[],elsewhere:Contact[]=[],past:Iterable<string>=[]){
  const owners=new Map<string,Set<string>>(),excludedNumbers=new Set<string>(past),excludedContacts=new Set<string>(),now=new Map<string,Set<string>>();
  function mark(n:string,id:string,allowed:boolean){
    if(n.length!==10)return;
    if(!allowed)excludedNumbers.add(n);
    if(!owners.has(n))owners.set(n,new Set());
    owners.get(n)!.add(id);
  }
  for(const c of contacts){
    const allowed=truckerContact(c),numbers=allowed?numbersOf(c):traceNumbers(c);
    if(!allowed)excludedContacts.add(c.id);
    else now.set(c.id,new Set(numbers));
    for(const n of numbers)mark(n,c.id,allowed);
  }
  for(const c of elsewhere)if(!truckerContact(c))for(const n of traceNumbers(c))excludedNumbers.add(n);
  for(const e of log){const ok=truckerList(e.list);for(const n of (ok?numbersIn:keepOut)(e.phone??''))mark(n,e.contactId,ok)}
  return {excludedContacts,unique:(phone:string)=>phone.length===10&&!excludedNumbers.has(phone)&&owners.get(phone)?.size===1,
    /** This agent still has the contact, on a Truckers list, with this number. */
    holds:(id:string,phone:string)=>!!now.get(id)?.has(phone)};
}
export function bookings(log:LogEvent[], contacts:Contact[], range:Range, tz:string){
  // Check ownership across all lists before narrowing the report. A shared
  // number must never import a POS or Hardcards transcript into this cohort.
  const {excludedContacts,unique:uniqueNumber}=numberScope(log,contacts);
  const notes=new Map(contacts.map(c=>[c.id,c.notes||'']));
  // Same UTC-month partitions and order as live/parts.split. The server
  // rechecks the actual row before sending any transcript to the model.
  const indices=new Map<LogEvent,number>(),sizes=new Map<string,number>();
  for(const e of log){
    if(!Number.isFinite(e.at))continue;
    const month=new Date(e.at).toISOString().slice(0,7);
    const i=sizes.get(month)??0;
    sizes.set(month,i+1);
    if(e.kind==='Tag'&&tagKind(e.tag)==='scheduled')indices.set(e,i);
  }
  const scheduled=realBookings(log), presented=realPresentations(log);
  const pending=new Map<string,LogEvent>(), rows:Booking[]=[];
  let unmatched=0,ambiguous=0;
  for(const e of [...log].sort((a,b)=>a.at-b.at)){
    if(e.kind!=='Tag'||!e.contactId)continue;
    const id=e.contactId,kind=tagKind(e.tag);
    if(scheduled.has(e)){pending.set(id,e);continue}
    if(kind==='scheduled')continue;
    const b=pending.get(id);
    const shown=presented.has(e);
    if(!shown&&kind!=='noshow'){
      if(['calledInto','callback','dnc','given','bad','notInterested'].includes(kind))pending.delete(id);
      continue;
    }
    pending.delete(id);
    if(excludedContacts.has(id)||!truckerList(e.list)||(b&&!truckerList(b.list)))continue;
    if(e.at<range.from || e.at>=range.to)continue;
    if(!b||e.at<=b.at||e.at-b.at>45*DAY_MS){unmatched++;continue}
    const phone=digits10(b.phone);
    const unique=uniqueNumber(phone);
    if(!unique)ambiguous++;
    const lines=(notes.get(id)||'').split(' | ');
    const entries=lines.filter(l=>l.startsWith(md(b.at,tz)+': Scheduled '));
    const original=entries.length===1?entries[0]:'';
    const starts=apptTimesInNotes(original,b.at,tz).filter(at=>at>b.at&&at<=e.at+60*minute);
    // An old slot after a move is unsafe for text attribution. Do not infer the slot from result time.
    const moved=lines.some(l=>/appointment moved|moved in google calendar/i.test(l));
    // The one-hour early-entry bound is enforced above. Allow three days for late reporting.
    const start=!moved&&starts.length===1&&e.at-starts[0]<=3*DAY_MS?starts[0]:undefined;
    rows.push({logIndex:indices.get(b),contactId:id,booked:b.at,resolved:e.at,shown,phone:unique?phone:'',start,
      note:starts.length===1?original.split(' - ').slice(1).join(' - '):''});
  }
  return {rows,unmatched,ambiguous};
}

const topics=[
  ['Will kit',/\bwill kit\b|last will/i],
  ['Accident coverage',/\bAD&D\b|accidental death|dismemberment|accident coverage/i],
  ['Discount card',/discount (?:card|plan)|ail plus/i],
  ['Beneficiaries',/beneficiar(?:y|ies)|emergency contact/i],
  ['Permanent benefits',/permanent (?:benefits|coverage)|whole life|cash value/i],
  ['Final expenses',/freedom of choice|final expenses?|funeral/i]
] as const;
const signals=[
  ['Time mentioned',/\b(?:\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?|o.clock)|\d{1,2}:\d{2})\b/i],
  ['Time reserved',/block (?:off|out)|set aside|put (?:it|that) (?:down|in)|mark your calendar|save (?:the|that) time|pencil you in/i],
  ['Attendance commitment',/count on you|anything (?:come up|prevent)|can you commit|will you be (?:there|available)|i.ll be there|see you then/i],
  ['Partner invited',/(?:spouse|husband|wife|partner).{0,45}(?:join|present|available|there|attend)/i],
  ['Join instructions',/zoom|google meet|click (?:on )?the link|join (?:the|our) meeting/i],
  ['Rapport question',/how (?:are you|is your|was your|long have you|long (?:did|do) you)|how.s (?:your|the)|what do you do for fun/i]
] as const;
export type Sample={source?:{booked?:number;logIndex?:number;id:string;lines:string[];contact?:string;delay?:number};shown:boolean; transcript:boolean; note:boolean; duration?:number; topics?:number; cues:Record<string,boolean>; messages?:Record<string,boolean>};
const reminder=/\b(remind(?:er|ing)?|appointment|meeting|zoom|google meet|checking in for|scheduled for|confirm(?:ing)? (?:your|our|the))\b/i;
const affirmative=/^(?:y|yes|yep|yeah|confirmed|confirm|sounds good|see you then|i.ll be there|that works)(?:[.! ,👍✅]+)?$/i;
export function analyze(rows:Booking[], evidence:Evidence[], transcriptOnly=false){
  const byPhone=new Map<string,Evidence[]>(),seen=new Set<string>();
  for(const e of evidence){
    const p=digits10(e.phone);
    if(p.length!==10||seen.has(e.id))continue;
    seen.add(e.id);
    if(!byPhone.has(p))byPhone.set(p,[]);
    byPhone.get(p)!.push(e);
  }
  return rows.map(b=>{
    const events=byPhone.get(b.phone)??[];
    const cutoff=Math.min(b.start??Infinity,b.resolved);
    const near=events.filter(e=>e.at<cutoff&&e.at>=b.booked-10*minute&&e.at<=b.booked+5*minute);
    const calls=near.filter(e=>e.type==='call'&&e.seconds!==0);
    const call=calls.length===1?calls[0]:undefined;
    const transcripts=events.filter(e=>e.type==='transcript'&&e.at<cutoff&&e.at>=b.booked-10*minute&&(
      call?.call ? e.call===call.call : near.includes(e)));
    const tx=calls.length<2&&transcripts.length===1?transcripts[0]:undefined;
    const note=[b.note,tx?.note,call?.note].filter(Boolean).join(' ');
    const text=[tx?.text,transcriptOnly?'':note].filter(Boolean).join('\n').trim();
    const sample:Sample={shown:b.shown,transcript:!!tx?.text,note:!!note,cues:{}};
    if(tx?.text)sample.source={booked:b.booked,logIndex:b.logIndex,id:tx.id,lines:tx.text.split('\n'),contact:b.contactId,delay:b.start?(b.start-b.booked)/minute:undefined};
    if(call?.seconds && call.seconds>0)sample.duration=call.seconds;
    if(text){
      sample.topics=0;
      for(const [key,re] of topics){sample.cues[key]=re.test(text); if(sample.cues[key])sample.topics++}
      for(const [key,re] of signals)sample.cues[key]=re.test(text);
    }
    if(b.start&&b.start>b.booked&&b.phone){
      const msgs=events.filter(e=>e.at>=b.booked&&e.at<cutoff);
      const sent=msgs.filter(e=>e.type==='out'&&(e.automatic||reminder.test(e.text??'')));
      const first=Math.min(...sent.map(e=>e.at));
      const replies=msgs.filter(e=>e.type==='in'&&e.at>first);
      sample.messages={'Appointment text':sent.length>0,
        'Logged reminder':sent.some(e=>e.automatic),
        ...(sent.length?{'Reply after text':replies.length>0,'Confirmation reply':replies.some(e=>affirmative.test(e.text?.trim()??''))}:{})};
      // Early outcomes truncate observation. Never move the two-hour window back to the result.
      if(b.start-b.booked>=120*minute && b.resolved>=b.start){
        const start=b.start;
        sample.messages['Text in final two hours']=sent.some(e=>e.at>=start-120*minute);
      }
    }
    return sample;
  });
}

export function textCoverage(rows:Sample[]){
  let shows=0, missed=0, totalShows=0;
  for(const row of rows){
    if(row.shown)totalShows++;
    if(row.messages!=null){
      if(row.shown)shows++;
      else missed++;
    }
  }
  const totalMissed=rows.length-totalShows;
  // Compare counts before rounding so exactly 80% and exactly 10 points both qualify.
  const eligible=totalShows>0 && totalMissed>0 &&
    shows*5>=totalShows*4 && missed*5>=totalMissed*4 &&
    Math.abs(shows*totalMissed-missed*totalShows)*10<=totalShows*totalMissed;
  return {shows,totalShows,missed,totalMissed,eligible};
}

export const tally=(rows:Sample[])=>{
  const n=rows.length,shows=rows.filter(r=>r.shown).length;
  return {n,shows,rate:n?shows/n:null};
};
export function comparisons(rows:Sample[]){
  const groups:{group:string;label:string;yes:ReturnType<typeof tally>;no:ReturnType<typeof tally>;diff:number|null;eligible:boolean}[]=[];
  function add(group:string,label:string,read:(r:Sample)=>boolean|undefined){
    const yes=tally(rows.filter(r=>read(r)===true)),no=tally(rows.filter(r=>read(r)===false));
    groups.push({group,label,yes,no,diff:yes.rate==null||no.rate==null?null:100*(yes.rate-no.rate),eligible:Math.min(yes.n,no.n)>=20});
  }
  for(const [key] of signals)add('Booking conversation',key,r=>r.cues[key]);
  for(const [key] of topics)add('Benefits covered',key,r=>r.cues[key]);
  add('Benefits covered','Two or more topics',r=>r.topics==null?undefined:r.topics>=2);
  // Incomplete time or phone evidence can skew the headline toward one outcome.
  if(!textCoverage(rows).eligible)return groups;
  for(const key of ['Appointment text','Logged reminder','Text in final two hours','Reply after text','Confirmation reply'])add('Text activity',key,r=>r.messages?.[key]);
  return groups;
}
