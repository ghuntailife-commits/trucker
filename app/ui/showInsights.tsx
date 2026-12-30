import {useEffect,useMemo,useRef,useState} from 'react';
import {LIVE} from '../../src/live/supabase';
import {reviewAccess,reviewOne} from '../../src/live/showReview';
import {similarCalls,answeredAsk,candidates,comparison,known,skipLabels,type SkipReason,cues,has,selectCases,stages,summary,wordStats,type Cue,type Case,type Finding,type Reading,type Reviewed} from '../../src/reports/showInsights';
import type {Sample} from '../../src/reports/showPatterns';
import s from './showInsights.module.css';

// Explicitly scripted demo. No model inference, no live data.
export function exampleDialogue(i:number){
  const lines:string[]=[],findings:Finding[]=[];
  function add(key:Cue,...turns:number[]){findings.push({key,turns})}
  function say(role:'Agent'|'Contact',words:string){return lines.push(role+': '+words)}
  const a=(t:string)=>say('Agent',t), c=(t:string)=>say('Contact',t);
  const intro=a('We’ll go over how to use your union benefits and name your beneficiaries.');
  add('purpose',intro);
  const job=c('I just got off the night shift.'), follow=a('Night shift can be tough. How did it go today?');
  if(i%2===0){add('rapport',job,follow,c('Busy, but we finished early.'));add('reflect',job,follow);add('followup',job,follow)}
  else lines[follow-1]='Agent: Thanks for taking a moment.';
  if(i%4===0){
    const q=c('How do I use the discount card?'), answer=a('At a participating pharmacy, show the card before paying for a prescription.');
    add('question',q);add('example',answer);
    if(i%8===0)add('detail',answer,a('Check the participating pharmacy list first. The discount varies by medicine and location.'));
  }
  if(i%5===0){
    const reason=c('I want to put my family in order. I need to make a will.');
    add('reason',reason);add('tailored',reason,a('Since a will is your priority, we can start with the will kit and go through the checklist.'));
  }
  if(i%3===1)add('flexible',a('We can work around your shift or meet on your day off.'));
  if(i%4===2)add('urgency',a('Let’s meet this week so you can use the card before your pharmacy visit.'));
  if(i%5===0)add('decider',a('Who makes benefit decisions in your household?'),c('My spouse and I decide together.'));
  if(i%4===0)add('partner',a('Will your spouse join us?'),c('Yes, we’ll join together from home.'));
  if(i%5===3)add('availability',a('What else do you have on Tuesday night?'),c('I finish at five and have the evening free.'));
  if(i%3===0)add('duration',a('The meeting takes about twenty minutes.'));
  if(i%4===3)add('link',a('Tap the link in my message to open the meeting.'),c('I see the join button now.'));
  if(i%4!==3){
    const options=i%4===0;
    const offer=a(options?'Would Tuesday at six or seven work better?':'Would Tuesday at seven work for you?');
    const choice=c(options?'Seven works better.':'Yes, that works.');
    add('offer',offer);add(options?'choice':'agree',offer,choice);
    if(i%3===0)add('confirm',choice,a('Great, Tuesday at seven it is.'));
  }else{
    const proposed=c('Could we meet Tuesday at seven?');
    add('confirm',proposed,a('Yes, Tuesday at seven works.'));
  }
  if(i%4===1){
    const conflict=c('My shift sometimes runs late.');add('conflict',conflict);
    if(i%3===0)add('solved',conflict,a('Would moving to your day off work?'),c('Yes, that solves it.'));
  }
  if(i%5!==1)add('ask',a('Can I count on you to be there?'));
  if(i%3===0||i%5===0){
    const slot=a('You’re booked for Tuesday at seven.');
    const yes=c('Tuesday at seven. I’ll be there. I just put it on my calendar.');
    add('promise',yes);add('repeat',slot,yes);add('hold',yes);
  }else if(i%2)add('hesitant',c('I think so, unless I get called in.'));
  else c('Okay, thanks.');
  if(i%4<2)add('text',a('Will you reply to my confirmation text?'),c('Yes, I will.'));
  if(i%4===2)add('backup',a('Text me before the meeting if your shift changes.'));
  if(i%5===2)add('fallback',a('If Tuesday falls through, can we use Wednesday at six as a backup?'),c('Yes, Wednesday at six is my backup.'));
  if(i%2)add('recap',a('At seven, open the meeting link in my text.'));
  return {lines,findings};
}

const pct=(p:number|null)=>p==null?'—':Math.round(100*p)+'%';
const pp=(p:number|null)=>p==null?'—':(p>0?'+':'')+(100*p).toFixed(1)+' pp';
const ratio=(r:ReturnType<typeof summary>)=>r.yes+' / '+r.n;
const count=(r:ReturnType<typeof summary>)=>pct(r.rate)+' · '+ratio(r);
const filters=['All reviewed','Under 24h notice','24h+ notice','Under 3 min','3 min or longer','Texted','Confirmed by text','Texted, no confirmation'];
function subset(row:Reviewed,i:number){
  return [true,row.delay!=null&&row.delay<1440,row.delay!=null&&row.delay>=1440,
    row.sample.duration!=null&&row.sample.duration<180,row.sample.duration!=null&&row.sample.duration>=180,
    !!row.sample.messages?.['Appointment text'],row.sample.messages?.['Confirmation reply']===true,
    row.sample.messages?.['Confirmation reply']===false][i];
}
function demoRead(rows:Case[]):Reviewed[]{
  return rows.map((row,i)=>({...row,...wordStats(row.lines),findings:exampleDialogue(Number(row.id.slice(1))).findings,...(i%9===4?{gap:140+i}:{})}));
}

/** Whether the calls left out turned out differently from the ones reviewed. Contacts who miss an appointment often leave
 *  the list, and their calls are then skipped, so the reviewed calls can look better than all bookings do. */
export function leftOut(reviewed:{sample:{shown:boolean}}[],skipped:{shown:boolean}[]){
  if(!reviewed.length||!skipped.length)return null;
  const shows=skipped.filter(x=>x.shown).length,seen=reviewed.filter(x=>x.sample.shown).length;
  return {text:`${shows} of ${skipped.length} skipped calls showed, compared with ${seen} of ${reviewed.length} reviewed.`,
    uneven:Math.abs(shows/skipped.length-seen/reviewed.length)>=.1};
}
export function skipGroups(rows:{number:number;label:string}[]){
  const groups=new Map<string,number[]>();
  for(const {label,number} of rows){
    const calls=groups.get(label)??[];
    calls.push(number);
    groups.set(label,calls);
  }
  return [...groups].sort((a,b)=>b[1].length-a[1].length);
}
export function ShowInsights({samples,agent}:{samples:Sample[];agent:string}){
  const all=useMemo(()=>candidates(samples),[samples]);
  const [limit,setLimit]=useState(20);
  const [done,setDone]=useState<Map<string,Reading|SkipReason>>(()=>new Map());
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const ctrl=useRef<AbortController|null>(null);
  useEffect(()=>()=>ctrl.current?.abort(),[]);
  // Shown only when the server says this agent's calls may be reviewed.
  const [on,setOn]=useState(!LIVE);
  useEffect(()=>{
    if(!LIVE)return;
    const c=new AbortController();setOn(false);
    void reviewAccess(agent,c.signal).then(ok=>{if(!c.signal.aborted)setOn(ok)});
    return ()=>c.abort();
  },[agent]);
  const chosen=LIVE?selectCases(all,limit):all;
  // The demo leaves out a few missed appointments, to show what that note looks like.
  const demoSkips=useMemo(()=>new Set(LIVE?[]:all.filter(r=>!r.sample.shown).slice(0,3).map(r=>r.id)),[all]);
  const reviewed=LIVE?chosen.flatMap(row=>{const r=done.get(row.id);return r&&typeof r!=="string"?[{...row,...r}]:[]}):demoRead(all.filter(r=>!demoSkips.has(r.id)));
  const pending=chosen.filter(r=>!done.has(r.id));
  const skipped=chosen.flatMap((row,i)=>{
    const value=demoSkips.has(row.id)?'moved':done.get(row.id);
    return typeof value==='string'?[{number:i+1,label:skipLabels[value],shown:row.sample.shown}]:[];
  });
  const bias=leftOut(reviewed,skipped),quiet=reviewed.filter(r=>r.gap).length,unsaved=reviewed.filter(r=>r.unsaved).length;
  const dropped=reviewed.reduce((n,r)=>n+(r.dropped??0),0);
  const run=async()=>{
    if(ctrl.current||!LIVE||!consent)return;
    const c=new AbortController();ctrl.current=c;setBusy(true);setError('');
    try{
      for(const row of pending){
        if(c.signal.aborted)break;
        const result=await reviewOne(agent,row,c.signal);
        if(c.signal.aborted)break;
        setDone(prev=>new Map(prev).set(row.id,result));
      }
    }catch(e){if(!c.signal.aborted)setError(e instanceof Error&&e.name==='Error'?e.message:'Could not connect. Try again.')}
    finally{ctrl.current=null;setBusy(false)}
  };
  if(!on)return null;
  return <section className={s.box} aria-label="AI conversation review">
    <header className={s.head}><div><div className={s.kicker}>{LIVE?'Truckers · AI transcript review':'Simulated AI review · fictional dialogue'}</div>
      <h2>Inside the booking call</h2></div><span className={s.badge}>{all.length} eligible / {samples.length} matched</span></header>
    {LIVE&&<><p>Claude reads eligible booking transcripts without outcome labels. Dispatch compares the results here. Basic masking removes common phone numbers, links and emails. Other personal details may remain.</p>
      {all.length>0?<><div className={s.controls}><label><input type="checkbox" disabled={busy} checked={consent} onChange={e=>setConsent(e.target.checked)}/> Use Claude for these calls · AI charges apply</label></div><div className={s.controls}>
        <select aria-label="Maximum calls in this review" value={limit} disabled={busy||!!done.size} onChange={e=>{setConsent(false);setLimit(+e.target.value)}}>
          {[10,20,30,40,50,60,100].map(n=><option key={n} value={n}>Up to {n} calls</option>)}</select>
        {busy?<button className="btn" onClick={()=>ctrl.current?.abort()}>Stop review</button>:pending.length>0?<button className="btn" disabled={!consent} onClick={run}>{done.size?'Continue with ':'Analyze '}{pending.length} calls</button>:null}
        <span role="status">{chosen.length-pending.length} / {chosen.length} processed · {reviewed.length} usable</span>
      </div><p>Start with 20 to check transcript quality. Use 60 or more for comparisons. This view clears when you leave or change dates. Saved results open again for free.</p></>:<p>No eligible two-speaker transcripts. Try a longer date range.</p>}
      {error&&<p role="alert">{error}</p>}</>}
    {(!LIVE||all.length>0)&&<details><summary>How charges work</summary>
      <p>Every request sent to Claude can be charged, even if no answer comes back or the result can’t be saved. Calls skipped before sending cost nothing.</p>
      <p>Opening a saved result is free. If we can’t tell whether a call was charged, we don’t send it again on our own. If Claude was too busy to take a call, a later review may send it again.</p>
      <p>Asking for a new review of a call is a new request and can cost again. Stop cancels calls that haven’t been sent. One already on its way can still be charged.</p>
    </details>}
    {bias&&<p className={bias.uneven?s.notice:undefined}>{bias.text}{bias.uneven&&' The comparisons below may not reflect all of your bookings.'}</p>}
    {unsaved>0&&<p className={s.notice}>{unsaved} {unsaved===1?'result':'results'} couldn’t be saved and will be gone when you leave this page. The {unsaved===1?'request':'requests'} may still have been charged.</p>}
    {quiet>0&&<p>{quiet} reviewed {quiet===1?'call has':'calls have'} a long quiet stretch in the middle. It may be a hold, or words that were never written down. Check the call before relying on “not detected”.</p>}
    {!!skipped.length&&<details><summary>{skipped.length} skipped · View reasons</summary>
      {skipGroups(skipped).map(([label,calls])=><p key={label}>
        <strong>{calls.length} · {label}</strong><br/>
        {calls.length===1?'Call':'Calls'} {calls.join(', ')}
      </p>)}
    </details>}
    {!!dropped&&<p>{dropped} invalid or duplicate findings discarded. Unverified behaviors are excluded from their comparison.</p>}
    {reviewed.length>0&&<Explore reviewed={reviewed} chosen={chosen}/>}
    <details><summary>How to interpret the comparison</summary>
      <p>Calls are sampled evenly by outcome date without selecting on attendance. Only uniquely matched two-speaker transcripts with at least four lines qualify. Unusable, oversized or invalid responses are skipped. A line reference can still be interpreted incorrectly.</p>
      <p>The AI panel always uses transcript evidence, regardless of the notes toggle above. Each rate is shows divided by reviewed bookings in that group. The approximate 95% interval uses Wilson bounds for the difference in proportions. Small groups, repeated contacts and testing many behaviors increase uncertainty. No adjustment for multiple comparisons. Filters narrow the sample and exclude missing information.</p>
      <p>Client share uses words, not audio time. Long agent stretches are consecutive agent words. Text confirmations come from the existing pre-appointment matching rules. Treat these as coaching questions, never predictions for individual contacts.</p>
    </details>
  </section>
}

// A call can include both behaviors. Unverified findings are never negatives.
export function bookingEvidence(rows:Reviewed[]){
  return (['repeat','recap'] as const).map(key=>{
    const usable=rows.filter(row=>known(row,key));
    return {key,detected:usable.filter(row=>has(row,key)).length,usable:usable.length,excluded:rows.length-usable.length};
  });
}
function behaviorName(cue:typeof cues[number]){
  return cue[0]==='repeat'?'Client read-back':cue[0]==='recap'?'Agent recap':cue[2];
}

function Explore({reviewed,chosen}:{reviewed:Reviewed[];chosen:Case[]}){
  const [duration,setDuration]=useState(false);
  const [filter,setFilter]=useState(0),[selected,select]=useState<Cue>('purpose');
  const [display,setDisplay]=useState('All'),[firstOnly,setFirstOnly]=useState(false);
  const rows=reviewed.filter(r=>subset(r,filter));
  const seen=new Set<string>();
  const rs=firstOnly?rows.filter(r=>{if(!r.contact||seen.has(r.contact))return false;seen.add(r.contact);return true}):rows;
  const def=cues.find(c=>c[0]===selected)!;
  const results=cues.filter(c=>duration||c[0]!=='duration').map(c=>({c,...comparison(rs,c[0])}));
  const result=results.find(x=>x.c===def)!;
  const {a,b,gap,lo,hi,enough,early,excluded}=result;
  const similar=similarCalls(rs,selected);
  const supported=rs.filter(r=>known(r,selected)&&has(r,selected));
  const relevant=supported.filter(r=>display==='All'||(display==='Showed')===r.sample.shown);
  const best=results.filter(r=>!r.early&&r.large&&r.gap!=null&&Math.abs(r.gap)>=.01).sort((x,y)=>Math.abs(y.gap!)-Math.abs(x.gap!))[0];
  return <>
    <div className={s.controls}>
      <label>Compare <select value={filter} onChange={e=>setFilter(+e.target.value)}>{filters.map((v,i)=><option value={i} key={v}>{v}</option>)}</select></label>
      <label><input type="checkbox" checked={firstOnly} onChange={e=>setFirstOnly(e.target.checked)}/> First per contact</label>
      <label><input type="checkbox" checked={duration} onChange={e=>{
        setDuration(e.target.checked);
        if(!e.target.checked&&selected==='duration'){select('purpose');setDisplay('All')}
      }}/> Include meeting length</label>
      <b>{rs.length} reviewed · {pct(summary(rs).rate)} showed</b>
    </div>
    <div className={s.evidence} role="group" aria-label="Check the agreed appointment time">
      {bookingEvidence(rs).map(({key,detected,usable,excluded})=>
        <button type="button" key={key} aria-pressed={selected===key} onClick={()=>{select(key);setDisplay('All')}}>
          <strong>{key==='repeat'?'Client read-back':'Agent recap'}</strong>
          <span>{key==='repeat'?'Client repeats the agreed day and time.':'Agent restates the time and next step.'}</span>
          <b>{usable?detected+' of '+usable+' detected':'No usable evidence'}</b>
          <span>{usable-detected} not detected · {excluded} unknown</span>
        </button>)}
    </div>
    <p>One call can include both. Select either behavior to check the transcript evidence.</p>
    <p>Comparisons need 10 bookings per side. Fewer than 30 shows is an early signal. Rankings need 30 shows and 20 bookings per side.</p>
    {best&&<button className={s.top} onClick={()=>{select(best.c[0]);setDisplay('All')}}>Largest observed gap with 20+ per side · {behaviorName(best.c)} {pp(best.gap)} ›</button>}
    <div className={s.frame}>
      <div className={s.menu} role="group" aria-label="Choose a behavior">
        {[...new Set(results.map(r=>r.c[1]))].map(group=>{
          const items=results.filter(r=>r.c[1]===group);
          return <details key={group+def[1]} open={def[1]===group}>
            <summary className={s.kicker}>{group} ({items.length})</summary>
            {items.map(({c,gap,enough,early,excluded})=>
              <button key={c[0]} type="button" aria-pressed={selected===c[0]} onClick={()=>{select(c[0]);setDisplay('All')}}>
                <span>{behaviorName(c)}{excluded>0&&<small className={s.unknown}>{excluded} unknown</small>}</span>
                <b className={!enough?s.muted:undefined}>{!enough?'Limited':early?'Early signal':pp(gap)}</b>
              </button>)}
          </details>;
        })}
      </div>
      <div className={s.detail} aria-live="polite">
        <h3>{behaviorName(def)}</h3><p>{def[3]}</p>
        <p>{a.n} detected · {b.n} not detected · {excluded} unknown. Unknowns are excluded from both groups.</p>
        {!enough?<p className={s.notice}>Limited data. Review examples below while more bookings accumulate.</p>:<>
        {early&&<p className={s.notice}>Early signal · {a.yes+b.yes} shows. Avoid coaching conclusions from this sample.</p>}
        {([['Detected',a],['Not detected',b]] as const).map(([label,stat])=><div className={s.bar} key={label}>
          <div><span>{label}</span><b>{count(stat)}</b></div><div><i style={{width:((stat.rate??0)*100)+"%"}}/></div>
        </div>)}
        <div className={s.delta}><strong>{pp(gap)}</strong> {lo!=null&&hi!=null&&<span>95% interval · {pp(lo)} to {pp(hi)}</span>}</div>
        <p>{lo!<=0&&hi!>=0?'The interval includes zero. The difference could go either way.':'Observed association only. Check timing and text confirmations before changing the script.'}</p>
        <details><summary>Similar calls · {similar.gap==null?'Limited overlap':pp(similar.gap)}</summary>
          <p>Compare the same behavior within four groups split at 3 minutes of call time and 24 hours of notice. Each needs 5 per side. {similar.used} of {rs.length} calls qualified. Weight by the smaller side of each group and show the gap once those weights total 20. Other factors may still explain it.</p>
        </details></>}
        <div className={s.controls}><b>Transcript evidence · {relevant.length}</b><select aria-label="Review examples by outcome" value={display} onChange={e=>setDisplay(e.target.value)}>{['All','Showed','No-show'].map(x=><option key={x}>{x}</option>)}</select></div>
        {!relevant.length&&<p>No matching examples in this selection.</p>}
        <div className={s.examples}>{relevant.map(r=>{
          const turns=r.findings.find(f=>f.key===selected)!.turns;
          return <details key={r.id+selected}><summary>{r.sample.shown?'Showed':'No-show'} · Call {chosen.findIndex(x=>x.id===r.id)+1} · {Math.round(r.clientShare*100)}% client words{r.gap?` · Quiet for ${r.gap<90?r.gap+' sec':Math.round(r.gap/60)+' min'}`:''}</summary>
          {r.lines.map((line,j)=>turns.some(n=>Math.abs(n-j-1)<=1)?<p key={j} className={turns.includes(j+1)?s.cited:''}><small>#{j+1}</small> {line}</p>:null)}
          </details>
        })}</div>
      </div>
    </div>
    <div className={s.cards}>
      <Buckets total={rs.length} title="What happened after the ask?" rows={rs.filter(r=>known(r,'ask','promise'))} items={[
        ['Commitment within 4 turns',answeredAsk],['Asked · no commitment within 4 turns',r=>has(r,'ask')&&!answeredAsk(r)],
        ['No direct ask detected',r=>!has(r,'ask')]]}/>
      <Buckets total={rs.length} title="Benefit explanation" rows={rs.filter(r=>known(r,'purpose','example','tailored','detail'))} items={['No explanation detected','Purpose only','Concrete example','Personalized example','Detailed walkthrough'].map(label=>[label,r=>stages(r)===label])}/>
      <Buckets total={rs.length} title="Client share of words" rows={rs} items={[['Below 25%',r=>r.clientShare<.25],['25–49%',r=>r.clientShare>=.25&&r.clientShare<.5],['50% or more',r=>r.clientShare>=.5],['Agent spoke 100+ words straight',r=>r.longestAgentRun>=100]]}/>
      <Buckets total={rs.length} title="Commitment and text follow-through" rows={rs.filter(r=>known(r,'promise')&&typeof r.sample.messages?.['Confirmation reply']==='boolean')} items={[
        ['Committed · confirmed',r=>has(r,'promise')&&r.sample.messages?.['Confirmation reply']===true],
        ['Committed · no confirmation',r=>has(r,'promise')&&r.sample.messages?.['Confirmation reply']===false],
        ['No commitment · confirmed',r=>!has(r,'promise')&&r.sample.messages?.['Confirmation reply']===true],
        ['Neither detected',r=>!has(r,'promise')&&r.sample.messages?.['Confirmation reply']===false]]}/>
    </div>
  </>;
}
function Buckets({title,rows,items,total}:{title:string;total:number;rows:Reviewed[];items:[string,(r:Reviewed)=>boolean][]}){
  return <div className={s.card}><h3>{title}</h3>{total>rows.length&&<p>{total-rows.length} unknown · excluded</p>}{items.map(([name,fn])=>{
    const group=summary(rows.filter(fn));
    return <div key={name}><span>{name}</span><b>{group.n<10||rows.length-group.n<10?group.n+' bookings':(group.yes<30?'Early · ':'')+count(group)}</b></div>
  })}</div>
}

