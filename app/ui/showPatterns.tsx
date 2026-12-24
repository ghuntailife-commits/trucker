import {useEffect,useMemo,useState} from 'react';
import type {Contact,LogEvent} from '../../src/rules/types';
import type {Range} from '../../src/reports/results';
import {analyze,bookings,comparisons,textCoverage,tally,type Sample,type Evidence,type Booking} from '../../src/reports/showPatterns';
import {LIVE} from '../../src/live/supabase';
import {showEvidence} from '../../src/live/showEvidence';
import { ShowInsights, exampleDialogue } from './showInsights';
import s from './showPatterns.module.css';

const percent=(n:number|null)=>n==null?'—':Math.round(n*100)+'%';
function Rate({rows}:{rows:ReturnType<typeof tally>}){
  if(rows.n<10)return <span className={s.rate}>{rows.n} bookings</span>;
  return <span className={s.rate}><b>{percent(rows.rate)}</b><span>{rows.shows} / {rows.n}</span>
    <span className={s.track}><i style={{width:percent(rows.rate??0)}}/></span></span>;
}

// Preview-only examples illustrate the controls even before the new production month has activity.
function examples(){
  const rows:Booking[]=[],evidence:Evidence[]=[];
  for(let i=0;i<96;i++){
    const phone=String(2025550100+i),booked=10000000,start=booked+(i%7<4?4:36)*3600000;
    const yes=i%3===0;
    rows.push({contactId:phone,phone,booked,start,shown:(i*37%101)<(yes?80:48),resolved:start+600000,note:i%5?'':'Mark your calendar'});
    evidence.push({phone,at:booked,id:'c'+i,type:'call',seconds:[360,52,117,225][i%4],call:phone});
    evidence.push({phone,at:booked,id:'t'+i,type:'transcript',call:phone,text:exampleDialogue(i).lines.join('\n')});
    if(i%5)evidence.push({phone,at:start-3600000,id:'o'+i,type:'out',automatic:i%2===0,text:'Appointment reminder'});
    if(yes)evidence.push({phone,at:start-3500000,id:'i'+i,type:'in',text:'Yes'});
  }
  return {rows,evidence};
}

function Breakdown({rows,label,bands}:{rows:Sample[];label:string;bands:[string,(s:Sample)=>boolean][]}){
  return <section className={s.card}><h3>{label}</h3>
    {bands.map(([name,match])=><div className={s.band} key={name}><span>{name}</span><Rate rows={tally(rows.filter(match))}/></div>)}
  </section>
}

export function ShowPatterns({agent,log,contacts,range,tz}:{agent:string;log:LogEvent[];contacts:Contact[];range:Range;tz:string}){
  const [strict,setStrict]=useState(false),[retry,again]=useState(0);
  const cohort=useMemo(()=>bookings(log,contacts,range,tz),[log,contacts,range.from,range.to,tz]);
  const demo=useMemo(()=>LIVE?null:examples(),[]);
  const [loaded,setLoaded]=useState<{cohort:typeof cohort; samples?:Sample[][]; error?:string}>();
  useEffect(()=>{
    const controller=new AbortController();
    const input=demo?.rows??cohort.rows;
    const request=demo?Promise.resolve(demo.evidence):showEvidence(agent,input,controller.signal);
    request.then(events=>{
      if(!controller.signal.aborted)setLoaded({cohort,samples:[analyze(input,events),analyze(input,events,true)]});
    }).catch(e=>{if(!controller.signal.aborted)setLoaded({cohort,error:e.message})});
    return ()=>controller.abort();
  },[agent,cohort,demo,retry]);
  if(!loaded||loaded.cohort!==cohort)return <div className="span4 dispatch-loading" role="status">Matching booking calls and texts…</div>;
  if(!loaded.samples)return <section className={'span4 '+s.card} role="alert">{loaded.error==='range'?'Choose a shorter period to include every event.':'Could not load call and message history.'} <button className="btn" onClick={()=>{setLoaded(undefined);again(retry+1)}}>Retry</button></section>;
  const rows=loaded.samples[strict?1:0], total=tally(rows);
  const groups=comparisons(rows), windows=textCoverage(rows);
  const count=(fn:(r:Sample)=>boolean)=>rows.filter(fn).length;
  const coverage=count(x=>x.topics!=null);
  const best=groups.filter(g=>g.yes.shows+g.no.shows>=30&&g.eligible&&g.diff!=null&&Math.abs(g.diff)>=1).sort((a,b)=>Math.abs(b.diff!)-Math.abs(a.diff!))[0];
  return <div className={'span4 '+s.wrap}>
    <section className={s.hero}>
      <div className={s.head}><div><div className="eyebrow">{demo?'Illustration · 96 invented appointments · fixed sample':range.label+' · by outcome date'}</div>
        <h2>Show patterns · Truckers</h2><p>Truckers only. POS and Hardcards are excluded.</p></div>
        <div className="seg mini">{['Calls + notes','Transcript only'].map((label,i)=><button key={label} aria-pressed={strict===!!i} className={strict===!!i?'on':''} onClick={()=>setStrict(!!i)}>{label}</button>)}</div>
      </div>
      <div className={s.head}><div><strong>{percent(total.rate)}</strong> <b>show rate</b><p>{total.shows} showed · {total.n-total.shows} no-shows</p></div>
      <div className={s.insight}>{best?<><b>Largest observed gap · {best.label}</b><p>{percent(best.yes.rate)} with the signal vs {percent(best.no.rate)} without it. {Math.abs(best.diff!).toFixed(1)} percentage points {best.diff!>0?'higher':'lower'}.</p></>:<b>{total.shows<30&&rows.length?'Early signal · Wait for 30 shows before ranking differences.':rows.length?'No comparison ready to rank.':'No matched outcomes. Try Last 30 days.'}</b>}
      <p>Patterns are associations. Scheduling delays, contact lists and prior conversations can affect both groups.</p></div></div>
    </section>
    <div className={s.cover}>{[['Matched outcomes',total.n],['Timed calls',count(r=>r.duration!=null)],['Transcripts',count(r=>r.transcript)],['Call notes',count(r=>r.note)],['Text windows',count(r=>!!r.messages)]].map(([k,v])=><div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    {!demo&&<small>{cohort.unmatched} unmatched outcome records excluded · {cohort.ambiguous} bookings without a unique phone match excluded from phone matching.</small>}
    <ShowInsights key={agent+":"+range.from+":"+range.to} agent={agent} samples={loaded.samples[0]} />
    <div className={s.pair}>
    <Breakdown rows={rows} label="Booking call length" bands={[
      ['Under 1 minute',r=>r.duration!=null&&r.duration<60],['1 to <3 minutes',r=>r.duration!=null&&r.duration>=60&&r.duration<180],
      ['3 to <5 minutes',r=>r.duration!=null&&r.duration>=180&&r.duration<300],['5+ minutes',r=>r.duration!=null&&r.duration>=300]]}/>
    <Breakdown rows={rows} label="Distinct benefit topics" bands={[
      ['None detected',r=>r.topics===0],['One topic',r=>r.topics===1],['Two topics',r=>r.topics===2],['Three or more',r=>(r.topics??0)>=3]]}/>
    </div>
    <div className={s.card}><h3>Compare the signals</h3>
    <p>{coverage} appointments have usable conversation evidence. Each fraction shows attendees divided by resolved bookings. Rates need 10 bookings. Gaps need 20 per side.</p>
    {['Booking conversation','Benefits covered','Text activity'].map(group=><section key={group}>
      {group==='Text activity'&&!windows.eligible?<h3>Text activity</h3>:
        <div className={s.row}><b>{group}</b><span>Detected</span><span>Unseen</span><span>Gap</span></div>}
      {group==='Text activity'&&<p>
        {windows.eligible?'Text comparisons use':'Text comparisons are hidden. Usable records cover'} {windows.shows} of {windows.totalShows} shows and {windows.missed} of {windows.totalMissed} no-shows.
        {!windows.eligible&&' Both groups need at least 80% coverage, with no more than 10 percentage points between them.'}
      </p>}
      {groups.filter(x=>x.group===group).map(x=><div className={s.row} key={x.label}><span>{x.label}{!x.eligible&&<small>Limited data</small>}{x.eligible&&x.yes.shows+x.no.shows<30&&<small>Early signal</small>}</span>
        <Rate rows={x.yes}/><Rate rows={x.no}/><b>{!x.eligible||x.diff==null?'—':(x.diff>0?'+':'')+x.diff.toFixed(1)+' pp'}</b></div>)}
    </section>)}</div>
    <details className={s.card}><summary>How matching works and what can be missed</summary>
      <p>Each booking can contribute one presented, sold or no-show outcome within 45 days. Rebookings replace unresolved bookings. Immediate presentations without a scheduled booking and pending appointments are excluded.</p>
      <p>One call on a uniquely matched number within 10 minutes before or 5 minutes after booking qualifies. Transcript and AI notes match by call ID when available. Booking notes come from the dated scheduling entry. Transcript only changes the conversation evidence, leaving call length and texts unchanged.</p>
      <p>English phrase matches identify possible commitments, rapport questions and benefit topics. Topic count approximates breadth. It cannot measure trust, explanation quality or whether a client understood. Missing evidence is excluded, and paraphrases or negations can be misread.</p>
      <p>Text comparisons require a unique phone match and one documented appointment time. We exclude moved or uncertain slots and outcomes recorded more than an hour early or 72 hours late. Logged reminders use Dispatch’s send ledger for that exact contact and slot. Sent or delivered appointment-related messages count before the appointment or result, whichever comes first. The final two hours require at least two hours of notice and a result recorded at or after the scheduled start. Replies and short confirmations such as “Yes” are compared only among texted bookings. A delivery record cannot prove a message was read.</p>
      <p>Unseen means no matching signal in available records. Limited data means fewer than 20 appointments on either side. Gaps are percentage points, rounded independently. Repeated contacts and chance can affect the largest gap.</p>
    </details>
  </div>;
}
