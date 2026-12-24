'use client';
// AI Calibration: George checks what the AI says about his calls against his own reading of them. In a blind batch this
// screen never receives the AI's answers until the server has locked his. Answers in progress stay in this browser.
import { useCallback,useEffect,useRef,useState,type ReactNode } from 'react';
import { GATE,type Rate } from '../../src/coach/showValidation';
import { VERDICT,WHY,behavior,minutes,verdict,type Answer,type Mode,type Prediction,type Verdict,type Why } from '../../src/calibration/score';
import { FOCUS,type Home,type Later,type Mine,type Opened } from '../../src/calibration/service';
import { ask,bring } from '../../src/live/calibration';
import { LIVE } from '../../src/live/supabase';
import type { SavedRow } from '../../src/calibration/server';
import type { Cue } from '../../src/reports/showInsights';
import s from './calibration.module.css';

type Batch=Home['batches'][number];
type Draft=Partial<Record<Cue,Mine>>;
type At={batch:string;call:string};
const GOAL=5,draftKey=(a:At)=>`dispatch-calibration:${a.batch}:${a.call}`;
const readDraft=(a:At):Draft=>{try{return JSON.parse(localStorage.getItem(draftKey(a))??'{}') as Draft}catch{return {}}};
const keepDraft=(a:At,d:Draft|null)=>{try{if(d)localStorage.setItem(draftKey(a),JSON.stringify(d));else localStorage.removeItem(draftKey(a))}catch{/* still works, just not after a reload */}};
const clearDrafts=()=>{try{for(const k of Object.keys(localStorage))if(k.startsWith('dispatch-calibration:'))localStorage.removeItem(k)}catch{/* nothing kept */}};
const pct=(n:number|null)=>n==null?'—':Math.round(n*100)+'%';
const range=(r:Rate)=>r.value==null?'':`${Math.round(r.lo*100)}–${Math.round(r.hi*100)}`;
const plural=(n:number,w:string)=>`${n} ${w}${n===1?'':'s'}`;
const clock=(n:number)=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const date=(n:number)=>new Date(n).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const words=(e:unknown)=>e instanceof Error?e.message:'That didn’t go through. Try again.';
const Icon=({d}:{d:string})=><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const I={check:'M5 12.5l4.5 4.5L19 7.5',x:'M6 6l12 12M18 6L6 18',q:'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01',lock:'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',dot:'M12 12h.01',link:'M14 7a5 5 0 0 1 0 10M10 17A5 5 0 0 1 10 7M8 12h8',undo:'M4 9h11a5 5 0 0 1 0 10H9M8 5L4 9l4 4',trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'};
const VLOOK:Record<Verdict,[string,string]>={correct:['good',I.check],negative:['good',I.check],evidence:['warn',I.link],false:['bad',I.x],missed:['bad',I.x],unknown:['quiet',I.q],excluded:['quiet',I.dot]};
const VChip=({v}:{v:Verdict})=><span className={s.chip+' '+s[VLOOK[v][0]]}><Icon d={VLOOK[v][1]}/>{VERDICT[v].label}</span>;
const ANSWER:Record<Answer,string>={yes:'It happened',no:'It didn’t',unsure:'Unsure',insufficient:'Not enough to tell',na:'Doesn’t apply'};
const aiWords=(p:Prediction)=>p.state==='yes'?'It happened':p.state==='no'?'It didn’t':'Couldn’t tell';
const left=(b:Batch)=>b.calls.filter(c=>!c.done);

export function CalibrationPage(){
  const [home,setHome]=useState<Home|null>(null),[error,setError]=useState(''),[at,setAt]=useState<At|null>(null),[tab,setTab]=useState<'overview'|'review'>('overview'),[picking,setPicking]=useState(false),[help,setHelp]=useState(false),[wiping,setWiping]=useState(false);
  const load=useCallback(async()=>{try{const h=await ask({action:'home'});setHome(h);setError('');return h}catch(e){setError(words(e));return null}},[]);
  useEffect(()=>{void load()},[load]);
  const resume=(b:Batch)=>{setAt({batch:b.id,call:(left(b)[0]??b.calls[0]).call});setTab('review')};
  const batch=home?.batches.find(b=>b.id===at?.batch)??home?.batches.find(b=>left(b).length)??home?.batches[0],here=batch&&at?.batch===batch.id&&batch.calls.some(c=>c.call===at.call)?at:batch?{batch:batch.id,call:(left(batch)[0]??batch.calls[0]).call}:null;
  const started=async(id:string)=>{setPicking(false);const b=(await load())?.batches.find(x=>x.id===id);if(b)resume(b)};
  return <main className={s.page} data-tab={tab}>
    <header className={s.top}>
      <nav className={s.tabs} aria-label="AI Calibration">{([['overview','Overview'],['review','Review']] as const).map(([k,l])=><button key={k} aria-current={tab===k?'page':undefined} onClick={()=>{setTab(k);if(k==='overview')void load()}}>{l}</button>)}</nav>
      <span className={s.private}><Icon d={I.lock}/>Only you can see this</span>
    </header>
    {!home?error?<div className={s.state} role="alert"><h2>Your reviews couldn’t load</h2><p>{error} Locked answers are saved.</p><button className="btn primary" onClick={()=>void load()}>Try again</button></div>:<div className={s.loading} role="status" aria-label="Loading your reviews">{Array.from({length:7},(_,i)=><i key={i}/>)}</div>
    :tab==='overview'?<Overview home={home} resume={resume} pick={()=>setPicking(true)} reload={load} wipe={()=>setWiping(true)}/>
    :here&&batch?<Review key={batch.id} batch={batch} batches={home.batches} at={here} go={setAt} resume={resume} reload={load} pick={()=>setPicking(true)} help={()=>setHelp(true)} blocked={picking||help}/>
    :<div className={s.state}><h2>No calls to review yet</h2><p>{home.waiting?'Pick a small batch. Five calls take about 12 minutes.':'Bring in the AI’s saved answers from the Overview first.'}</p>{home.waiting>0&&<button className="btn primary" onClick={()=>setPicking(true)}>Start a batch</button>}</div>}
    {picking&&home&&<NewBatch waiting={home.waiting} close={()=>setPicking(false)} started={started}/>}
    {help&&<Keys close={()=>setHelp(false)}/>}
    {wiping&&<Wipe close={()=>setWiping(false)} done={async()=>{setWiping(false);clearDrafts();setAt(null);await load()}}/>}
  </main>;
}

/* ---------- Overview ---------- */
const Num=({r}:{r:Rate})=><span className={s.fig}>{pct(r.value)}<small>{range(r)}</small></span>;
const Meter=({yes,no}:{yes:number;no:number})=><span className={s.meter} title={`The AI gave an answer on ${yes} calls where it happened and ${no} where it didn’t`}>{([['yes',yes,GATE.yes],['no',no,GATE.no]] as const).map(([k,n,goal])=><span key={k}><i><i data-full={n>=goal||undefined} style={{width:Math.min(1,n/goal)*100+'%'}}/></i>{n} {k}</span>)}</span>;
function Overview({home,resume,pick,reload,wipe}:{home:Home;resume:(b:Batch)=>void;pick:()=>void;reload:()=>Promise<unknown>;wipe:()=>void}){
  const b=home.batches.find(x=>left(x).length),n=b?left(b).length:0,done=home.batches.reduce((t,x)=>t+x.calls.length-left(x).length,0),nothing=!home.waiting&&!home.batches.length;
  const [mode,setMode]=useState<Mode>('blind');
  return <div className={s.over}>
    <section className={s.now}>
      <div className={s.ring} style={{'--p':Math.min(1,home.today/GOAL)*360+'deg'} as React.CSSProperties} role="img" aria-label={`${home.today} of ${GOAL} calls today`}><b>{home.today}</b><span>of {GOAL} today</span></div>
      <div className={s.nowText}>{b?<><h2>{plural(n,'call')} left in your batch</h2><p>About {minutes(n,b.behaviors.length,b.mode)} minutes. {b.mode==='blind'?'Blind: the AI’s answers stay hidden until you lock yours.':'Assisted: you see the AI’s answers as you go.'}</p></>
        :nothing?<><h2>Start with the AI’s saved answers</h2><p>Bring in answers the AI already gave. Nothing is sent to the AI, so it costs nothing.</p></>
        :<><h2>{done?'You’re caught up':'Start with five calls'}</h2><p>{home.waiting?`${plural(home.waiting,'call')} waiting. You say what happened, lock your answers, then see what the AI said.`:'Every call with a saved AI answer has been reviewed.'}</p></>}</div>
      <div className={s.nowActs}>{b&&<button className="btn primary" onClick={()=>resume(b)}>Pick up at {left(b)[0].name}</button>}{nothing?<BringIn reload={reload}/>:home.waiting>0&&<button className={'btn'+(b?'':' primary')} onClick={pick}>Start a batch</button>}</div>
    </section>
    {!nothing&&<section className={s.block}>
      <div className={s.head}><h2>How the AI is doing, one behavior at a time</h2><p>{mode==='blind'?'From calls you judged before seeing the AI’s answer.':'You saw the AI’s answer first, so this shows how often you agreed, not how accurate it is.'} Nothing here turns anything on.</p></div>
      <div className="seg mini" role="group" aria-label="Which reviews">{(['blind','assisted'] as const).map(m=><button key={m} className={mode===m?'on':''} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m==='blind'?'Blind':'Assisted'}</button>)}</div>
      <div className={s.scroll}><table className={s.table}><thead><tr><th>Behavior</th><th>Answered examples <small>at least {GATE.yes} each</small></th><th className={s.num}>{mode==='blind'?'Right when it says yes':'Agreed when AI said yes'}</th><th className={s.num}>Found when it answered</th><th className={s.num}>Found, all calls</th><th className={s.num}>Couldn’t tell</th><th className={s.num}>Right lines</th></tr></thead>
        <tbody>{home.scores.map(x=>{const t=x[mode];return <tr key={x.behavior}><td>{behavior(x.behavior).name}</td><td><Meter yes={t.judgedYes} no={t.judgedNo}/></td><td className={s.num}><Num r={t.precision}/></td><td className={s.num}><Num r={t.recall}/></td><td className={s.num}><Num r={t.caught}/></td><td className={s.num}><span className={(t.unknownRate.value??0)>GATE.unknown?s.over20:undefined}>{pct(t.unknownRate.value)}</span></td><td className={s.num}>{pct(t.evidence.value)}</td></tr>})}</tbody></table></div>
      <p className="hint">The small numbers are the likely range. With only a few calls, it’s wide. “Found, all calls” counts “couldn’t tell” as a miss. This is practice: it shows where the AI slips, and can’t clear a behavior for use.{home.stale?` ${plural(home.stale,'older answer')} left out because the behavior’s wording changed.`:''}</p>
    </section>}
    {home.batches.length>0&&<section className={s.block}><div className={s.head}><h2>Your batches</h2></div>
      <ul className={s.batches}>{home.batches.map(x=>{const k=x.calls.length-left(x).length;return <li key={x.id}><button onClick={()=>resume(x)}><b>{date(x.at)}</b><span>{x.mode==='blind'?'Blind':'Assisted'} · {plural(x.behaviors.length,'behavior')}</span><i className={s.bar}><i style={{width:k/x.calls.length*100+'%'}}/></i><em>{k} of {x.calls.length}</em></button></li>})}</ul></section>}
    {!nothing&&<div className={s.manage}>{LIVE&&<BringIn reload={reload}/>}<button className="linkish" onClick={wipe}>Delete all calibration data</button></div>}
  </div>;
}
/** Reads the private file from the paid check here, and sends it one client at a time. It holds fingerprints and line numbers, no words. */
function BringIn({reload}:{reload:()=>Promise<unknown>}){
  const [note,setNote]=useState(''),[busy,setBusy]=useState(false),box=useRef<HTMLInputElement>(null);
  const read=async(f:File|undefined)=>{
    if(!f)return;
    setBusy(true);
    try{
      const rows=(JSON.parse(await f.text()) as SavedRow[]).filter(r=>r?.key==='dispatch-show-ai-calls');
      if(!rows.length)throw Error('That file doesn’t hold saved AI answers.');
      let added=0,already=0,out=0;
      for(const [i,r] of rows.entries()){setNote(`Checking ${i+1} of ${rows.length}`);const x=await bring({key:r.key,part:r.part,value:{calls:r.value.calls}});added+=x.added;already+=x.already;out+=Object.values(x.left).reduce((a,b)=>a+b,0)}
      setNote(`Added ${added}.${already?` ${already} were already here.`:''}${out?` ${out} left out because they no longer match your records.`:''}`);
      await reload();
    }catch(e){setNote(e instanceof SyntaxError?'That file doesn’t hold saved AI answers.':words(e))}
    finally{setBusy(false);if(box.current)box.current.value=''}
  };
  if(!LIVE)return <p className="hint">In the live version, you’d choose the saved answers file here.</p>;
  return <span className={s.bring}><input ref={box} type="file" accept="application/json,.json" hidden onChange={e=>void read(e.target.files?.[0])}/><button className="btn" disabled={busy} onClick={()=>box.current?.click()}>Bring in saved AI answers</button>{note&&<small role="status">{note}</small>}</span>;
}

/* ---------- Review ---------- */
function Review({batch:b,batches,at,go,resume,reload,pick,help,blocked}:{batch:Batch;batches:Batch[];at:At;go:(a:At)=>void;resume:(b:Batch)=>void;reload:()=>Promise<Home|null>;pick:()=>void;help:()=>void;blocked:boolean}){
  const [c,setC]=useState<Opened|null>(null),[error,setError]=useState<{text:string;gone:boolean}|null>(null),[draft,setDraft]=useState<Draft>({}),[n,setN]=useState(0),[changing,setChanging]=useState<Mine|null>(null),[why,setWhy]=useState<Why|undefined>(),[busy,setBusy]=useState(false),[queue,setQueue]=useState(false),[said,setSaid]=useState('');
  const past=useRef<Draft[]>([]),box=useRef<HTMLDivElement>(null),turn=useRef(0),audio=useAudio(c);
  const id=at.call,pos=b.calls.findIndex(x=>x.call===id),rest=left(b),name=b.calls[pos]?.name;
  const open=useCallback(async()=>{
    const mine=++turn.current;setC(null);setError(null);setSaid('');setN(0);setChanging(null);past.current=[];setDraft(readDraft({batch:b.id,call:id}));
    try{const x=await ask({action:'open',batch:b.id,call:id});if(turn.current===mine)setC(x)}
    catch(e){if(turn.current===mine)setError({text:words(e),gone:!!(e as {gone?:boolean}).gone})}
  },[b.id,id]);
  // Stay on this call once it is on screen, or locking it would jump straight to the next one. And let go of
  // the button that opened this page, or Enter would press it again instead of moving on.
  useEffect(()=>{go(at);(document.activeElement as HTMLElement|null)?.blur()},[]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{void open();return ()=>{turn.current++}},[open]);
  useEffect(()=>{box.current?.scrollTo({top:0})},[id]);
  const locked=!!c?.locked,blind=b.mode==='blind',key=b.behaviors[Math.min(n,b.behaviors.length-1)],given=locked?c!.mine!:draft,all=b.behaviors.every(k=>draft[k]);
  const mine:Mine|undefined=changing??(locked?c!.later?.[key]??c!.mine?.[key]:draft[key]),editable=!!c&&!busy&&(!locked||!!changing);
  const step=(d:number)=>{setN(v=>Math.max(0,Math.min(b.behaviors.length-1,v+d)));setChanging(null)};
  const put=(m:Mine)=>{if(locked){setChanging(m);return}past.current=[...past.current.slice(-39),draft];const next={...draft,[key]:m};setDraft(next);keepDraft(at,next)};
  const onward=()=>{const N=b.behaviors.length,i=Array.from({length:N-1},(_,j)=>(n+1+j)%N).find(j=>!draft[b.behaviors[j]]);if(i!=null)setN(i)};
  const answer=(a:Answer)=>{if(!editable)return;put({answer:a,turns:a==='yes'&&mine?.answer==='yes'?mine.turns:[]});if(a!=='yes'&&!locked)onward()};
  const line=(t:number)=>{if(!editable)return;const had=mine?.answer==='yes'?mine.turns:[];put({answer:'yes',turns:had.includes(t)?had.filter(x=>x!==t):[...had,t].sort((p,q)=>p-q).slice(-4)})};
  const undo=()=>{const last=past.current.pop();if(!last||locked||busy)return;setDraft(last);keepDraft(at,last);const i=b.behaviors.findIndex(k=>!last[k]);if(i>=0)setN(i)};
  /** Runs one request at a time, and ignores its answer if another call is on screen by then. */
  const run=async(f:()=>Promise<void>)=>{if(busy)return;setBusy(true);setSaid('');const mine=turn.current;try{await f()}catch(e){if(turn.current===mine)setSaid(words(e))}finally{setBusy(false)}};
  const lock=()=>{if(!c||locked||!all)return;const mine=turn.current;void run(async()=>{
    const x=await ask({action:'lock',...at,rev:c.rev,answers:b.behaviors.map(k=>({behavior:k,...draft[k]!}))});
    keepDraft(at,null);past.current=[];void reload();
    if(turn.current!==mine)return;
    setC(x);setN(Math.max(0,b.behaviors.findIndex(k=>['false','missed','evidence'].includes(verdict(x.mine![k]!,x.ai![k]!)))));
  })};
  const saveLater=()=>changing&&c&&void run(async()=>{const mine=turn.current,x=await ask({action:'later',...at,rev:c.rev,behavior:key,...changing,why:c.later?.[key]?.why});if(turn.current===mine){setC(x);setChanging(null)}});
  const explain=(w:Why)=>c&&void run(async()=>{const now=c.later?.[key]??c.mine![key]!,mine=turn.current,x=await ask({action:'later',...at,rev:c.rev,behavior:key,answer:now.answer,turns:now.turns,why:c.later?.[key]?.why===w?null:w});if(turn.current===mine)setC(x)});
  const saveNote=(note:string)=>run(async()=>{const mine=turn.current,k=key,x=await ask({action:'note',...at,behavior:k,note});if(turn.current===mine){setC(v=>v&&{...v,notes:{...v.notes,[k]:x.note}});setSaid('Note saved.')}});
  const next=()=>{const todo=rest.filter(x=>x.call!==id),after=todo.find(x=>b.calls.indexOf(x)>pos)??todo[0]??b.calls[pos+1];if(after)go({batch:b.id,call:after.call})};
  const to=(i:number)=>{const x=b.calls[i];if(x&&!busy){setQueue(false);go({batch:b.id,call:x.call})}};
  const remove=(forget:boolean)=>void run(async()=>{
    if(forget&&!window.confirm('Delete this person’s saved AI answers and everything you said about them here? This can’t be undone.'))return;
    if(forget)await ask({action:'forget',call:id});else await ask({action:'drop',...at});
    keepDraft(at,null);const h=await reload(),x=h?.batches.find(y=>y.id===b.id);
    if(x)go({batch:x.id,call:(left(x)[0]??x.calls[0]).call});
  });
  const act=useRef<(e:KeyboardEvent)=>void>(()=>{});
  act.current=e=>{
    const el=e.target as HTMLElement;
    if(blocked||/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName)||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||document.querySelector('.modal-bg,dialog[open]'))return;
    const k=e.key.toLowerCase();
    if((k===' '||k==='enter')&&el?.closest?.('button,summary,a'))return;
    const map:Record<string,()=>void>={y:()=>answer('yes'),n:()=>answer('no'),u:()=>answer('unsure'),i:()=>answer('insufficient'),x:()=>answer('na'),arrowdown:()=>step(1),arrowup:()=>step(-1),arrowright:()=>to(pos+1),arrowleft:()=>to(pos-1),l:lock,
      enter:()=>changing?saveLater():locked?n<b.behaviors.length-1?step(1):rest.length&&next():all?lock():onward(),z:undo,' ':audio.toggle,'?':help,escape:()=>{setChanging(null);setQueue(false)}};
    if(map[k]){e.preventDefault();map[k]()}
  };
  useEffect(()=>{const f=(e:KeyboardEvent)=>act.current(e);window.addEventListener('keydown',f);return ()=>window.removeEventListener('keydown',f)},[]);
  useEffect(()=>{if(locked)box.current?.querySelector('[data-ai],[data-you]')?.scrollIntoView({block:'center'})},[locked,key,id]);
  // A mouse click shouldn't leave a button focused, or Enter would press it again instead of moving on.
  const unfocus=(e:React.MouseEvent)=>{if((e.target as HTMLElement).closest('button')){e.preventDefault();(document.activeElement as HTMLElement|null)?.blur()}};
  const ai=c?.ai?.[key],agree=()=>{if(!ai||ai.state==='unknown'||locked)return;put({answer:ai.state,turns:ai.turns});onward()};
  return <div className={s.review} onMouseDown={unfocus}>
    <aside className={s.queue+(queue?' '+s.showq:'')} aria-label="Calls to review">
      <div className={s.qhead}><label><select aria-label="Batch" value={b.id} onChange={e=>{const x=batches.find(y=>y.id===e.target.value);if(x)resume(x)}}>{batches.map(x=><option key={x.id} value={x.id}>{date(x.at)}, {x.mode}, {plural(x.calls.length,'call')}</option>)}</select></label>
        <div className={s.prog}><i className={s.bar}><i style={{width:(b.calls.length-rest.length)/b.calls.length*100+'%'}}/></i><span>{b.calls.length-rest.length} of {b.calls.length} done · {rest.length?`${minutes(rest.length,b.behaviors.length,b.mode)} min left`:'finished'}</span></div></div>
      <ol className={s.calls}>{b.calls.map((x,i)=><li key={x.call}><button aria-current={x.call===id?'true':undefined} disabled={busy} onClick={()=>to(i)}><span className={s.tick} data-on={x.done||undefined}>{x.done&&<Icon d={I.check}/>}</span><span><b>{x.name}</b></span></button></li>)}</ol>
      <button className="btn" onClick={pick}>Start a batch</button>
    </aside>
    <section className={s.call} aria-label={name}>
      <div className={s.chead}><div><h2>{name}<span className={s.of}> {pos+1} of {b.calls.length}</span></h2><p>{c?`Booked ${date(c.day)}${c.secs?' · '+clock(c.secs):''}${c.gaps?' · call length unknown, so words could be missing':''}`:'\u00a0'}</p></div>
        <div className={s.ctools}><button className={'iconbtn '+s.qbtn} onClick={()=>setQueue(!queue)} aria-expanded={queue} aria-label="Show the list of calls"><Icon d="M4 6h16M4 12h16M4 18h10"/></button>
          <button className="iconbtn" disabled={pos<1||busy} onClick={()=>to(pos-1)} aria-label="Previous call" title="Previous call (←)"><Icon d={I.left}/></button><button className="iconbtn" disabled={pos>=b.calls.length-1||busy} onClick={()=>to(pos+1)} aria-label="Next call" title="Next call (→)"><Icon d={I.right}/></button>
          <button className="iconbtn" disabled={locked||!past.current.length} onClick={undo} aria-label="Undo" title="Undo (Z)"><Icon d={I.undo}/></button>
          <button className="iconbtn" disabled={busy} onClick={()=>remove(true)} aria-label="Delete this call from calibration" title="Delete this call from calibration"><Icon d={I.trash}/></button>
          <button className={'btn '+s.wide} onClick={help} title="Keyboard shortcuts (?)">Keys</button></div></div>
      {c?.audio&&<div className={s.player}><audio ref={audio.ref} controls preload="none" src={c.audio} onTimeUpdate={audio.tick}/></div>}
      <div className={s.lines} ref={box}>{error?<div className={s.state} role="alert"><h2>{error.gone?'This call is out':'This call couldn’t load'}</h2><p>{error.text}</p>{error.gone&&!b.calls[pos]?.done?<button className="btn primary" disabled={busy} onClick={()=>remove(false)}>Take it out of the batch</button>:<button className="btn primary" onClick={()=>void open()}>Try again</button>}</div>
        :!c?<div className={s.loading} role="status" aria-label="Loading the call">{Array.from({length:7},(_,i)=><i key={i}/>)}</div>
        :<Transcript c={c} you={mine?.answer==='yes'?mine.turns:[]} ai={ai?.turns??[]} on={editable?line:undefined} now={audio.at} seek={c.audio?audio.seek:undefined}/>}</div>
    </section>
    <aside className={s.judge} aria-label="Your assessment">
      <div className={s.jhead}><span>{locked?'You and the AI':blind?'What happened on this call':'Check the AI’s answers'}</span><span className={s.mode}><Icon d={blind?I.lock:I.eye}/>{locked?'Locked':blind?'Blind':'Assisted'}</span></div>
      {c&&<><div className={s.pager}>{b.behaviors.map((k,i)=><button key={k} data-done={given[k]?true:undefined} aria-current={k===key?'true':undefined} aria-label={`${behavior(k).name}${given[k]?', answered':''}`} onClick={()=>{setN(i);setChanging(null)}}/>)}</div>
      <ol className={s.items}>{b.behaviors.map((k,i)=>{const a=given[k],on=k===key,p=c.ai?.[k],v=locked&&a&&p?verdict(a,p):null,later=c.later?.[k];return <li key={k} data-on={on||undefined}>
        <button className={s.item} aria-expanded={on} onClick={()=>{setN(i);setChanging(null)}}><span>{behavior(k).name}</span>{v?<VChip v={v}/>:a?<em>{ANSWER[a.answer]}{a.answer==='yes'&&a.turns.length?` · ${plural(a.turns.length,'line')}`:''}</em>:p?<em className={s.aiword}>AI: {aiWords(p).toLowerCase()}</em>:<em className={s.todo}>To do</em>}</button>
        {on&&<div className={s.body}><p>{behavior(k).definition}</p>
          {p&&<Compare mine={a} later={later} ai={p} v={v}/>}
          {!locked&&p&&p.state!=='unknown'&&<button className={'btn primary '+s.agree} disabled={busy} onClick={agree}>AI is right</button>}
          {editable?<><div className={s.answers} role="group" aria-label={behavior(k).name}>{(['yes','no','unsure'] as const).map(x=><button key={x} data-a={x} aria-pressed={mine?.answer===x} onClick={()=>answer(x)}>{ANSWER[x]}<kbd>{x[0].toUpperCase()}</kbd></button>)}</div>
            <div className={s.less}>{(['insufficient','na'] as const).map(x=><button key={x} aria-pressed={mine?.answer===x} onClick={()=>answer(x)}>{ANSWER[x]}</button>)}</div>
            {mine?.answer==='yes'&&<p className={s.tip}>{mine.turns.length?`Marked ${mine.turns.length===1?'line':'lines'} ${mine.turns.join(', ')}.`:'Tap the lines that show it.'}</p>}
            {changing&&<div className={s.nowActs}><button className="btn primary" onClick={saveLater}>Save new answer</button><button className="btn" onClick={()=>setChanging(null)}>Cancel</button></div>}</>
          :locked&&<button className="linkish" disabled={busy} onClick={()=>setChanging({...(later??a!)})}>Change my answer</button>}
          {v&&!changing&&(['false','missed','evidence','unknown'].includes(v)||later?.why||c.notes?.[k])&&<Explain key={id+k} why={later?.why} note={c.notes?.[k]} busy={busy} set={explain} save={saveNote}/>}
        </div>}</li>})}</ol>
      {said&&<p className={s.said} role="status">{said}</p>}
      <div className={s.foot}>{!locked?<><button className="btn primary" disabled={!all||busy} onClick={lock} title="Lock and compare (L)"><Icon d={I.lock}/>{busy?'Saving':all?'Lock and compare':`${b.behaviors.filter(k=>!draft[k]).length} left to answer`}</button>{rest.length>1&&<button className="btn" disabled={busy} onClick={next}>Skip for now</button>}</>
        :rest.some(x=>x.call!==id)?<button className="btn primary" disabled={busy} onClick={next}>Next call</button>:<div className={s.fin}><b>Batch finished</b><button className="btn primary" onClick={pick}>Start another batch</button></div>}</div></>}
    </aside>
  </div>;
}
function Compare({mine,later,ai,v}:{mine?:Mine;later?:Later;ai:Prediction;v:Verdict|null}){
  const at=(t:number[])=>t.length?<small>line{t.length>1?'s':''} {t.join(', ')}</small>:null,changed=later&&mine&&(later.answer!==mine.answer||later.turns.join()!==mine.turns.join());
  return <div className={s.compare}>{mine&&<div data-who="you"><span>You</span><b>{ANSWER[mine.answer]}</b>{at(mine.turns)}</div>}<div data-who="ai"><span>AI</span><b>{aiWords(ai)}</b>{at(ai.turns)}</div>
    {changed&&<div data-who="later"><span>You, after</span><b>{ANSWER[later.answer]}</b>{at(later.turns)}</div>}{v&&<p>{VERDICT[v].plain}{changed?' Your first answer is the one that’s scored.':''}</p>}</div>;
}
function Explain({why,note,busy,set,save}:{why?:Why;note?:string;busy:boolean;set:(w:Why)=>void;save:(n:string)=>void}){
  const [text,setText]=useState(note??'');
  useEffect(()=>setText(note??''),[note]);
  return <div className={s.why}><span>What went wrong? <small>Optional</small></span><div>{WHY.map(x=><button key={x} disabled={busy} aria-pressed={why===x} onClick={()=>set(x)}>{x}</button>)}</div>
    <textarea aria-label="Your reasoning" rows={2} maxLength={300} placeholder="Add a note. Leave out names and numbers." value={text} onChange={e=>setText(e.target.value)}/>
    {text.trim()&&text!==note&&<button className="btn" disabled={busy} onClick={()=>save(text)}>Save note</button>}<small>Notes are deleted after 12 months.</small></div>;
}
function Transcript({c,you,ai,on,now,seek}:{c:Opened;you:number[];ai:number[];on?:(turn:number)=>void;now:number|null;seek?:(n:number)=>void}){
  const playing=now==null?-1:c.lines.findLastIndex(l=>l.at!=null&&l.at<=now);
  return <ol className={s.talk}>{c.lines.map((l,i)=>{const t=i+1,m=you.includes(t),a=ai.includes(t);return <li key={i} data-agent={l.agent||undefined} data-you={m||undefined} data-ai={a||undefined} data-now={i===playing||undefined}>
    {l.at==null?<span className={s.time}/>:seek?<button className={s.time} onClick={()=>seek(l.at!)} aria-label={`Play from ${clock(l.at)}`}>{clock(l.at)}</button>:<span className={s.time}>{clock(l.at)}</span>}
    <button className={s.say} disabled={!on} aria-pressed={on?m:undefined} onClick={()=>on?.(t)}><span className={s.who}><em>{t}</em>{l.agent?'Agent':'Client'}{m&&<i>You</i>}{a&&<i data-ai>AI</i>}</span>{l.text}</button></li>})}</ol>;
}
function useAudio(c:Opened|null){
  const ref=useRef<HTMLAudioElement>(null),[at,setAt]=useState<number|null>(null),src=c?.audio;
  useEffect(()=>setAt(null),[src]);
  const play=()=>void ref.current?.play().catch(()=>{});
  return {ref,at,tick:()=>setAt(ref.current?.currentTime??null),toggle:()=>{const a=ref.current;if(!a)return;if(a.paused)play();else a.pause()},seek:(n:number)=>{const a=ref.current;if(a){a.currentTime=n;play()}}};
}

/* ---------- Dialogs ---------- */
function Dialog({label,close,wide,children}:{label:string;close:()=>void;wide?:boolean;children:ReactNode}){
  const box=useRef<HTMLDivElement>(null);
  useEffect(()=>{const back=document.activeElement as HTMLElement|null;box.current?.focus();const f=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',f);return ()=>{window.removeEventListener('keydown',f);back?.focus?.()}},[]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="modal-bg" onMouseDown={e=>e.target===e.currentTarget&&close()}><div ref={box} tabIndex={-1} className={'modal'+(wide?' wide':'')+' '+s.modal} role="dialog" aria-modal="true" aria-label={label}><h2>{label}</h2>{children}</div></div>;
}
function NewBatch({waiting,close,started}:{waiting:number;close:()=>void;started:(id:string)=>Promise<void>}){
  const [mode,setMode]=useState<Mode>('blind'),[size,setSize]=useState(5),[on,setOn]=useState<Cue[]>(FOCUS),[busy,setBusy]=useState(false),[said,setSaid]=useState(''),n=Math.min(size,waiting);
  const flip=(k:Cue)=>setOn(v=>v.includes(k)?v.length>1?v.filter(x=>x!==k):v:FOCUS.filter(x=>x===k||v.includes(x)));
  const go=async()=>{setBusy(true);setSaid('');try{await started((await ask({action:'start',mode,size:n,behaviors:on})).batch)}catch(e){setSaid(words(e));setBusy(false)}};
  return <Dialog label="Start a batch" close={close} wide>
    <div className={s.choice}>{([['blind','Blind','You answer first. The AI’s answers stay hidden until you lock yours. This is what measures accuracy.'],['assisted','Assisted','You see the AI’s answers and check them. Faster, but it only measures whether you agree.']] as const).map(([k,l,t])=><button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}><b>{l}</b><span>{t}</span></button>)}</div>
    <div className={s.size}><span>How many calls</span><div className="seg mini">{[5,10,20].map(x=><button key={x} className={size===x?'on':''} aria-pressed={size===x} onClick={()=>setSize(x)}>{x}</button>)}</div><input type="number" min={1} max={50} value={size} aria-label="Another number" onChange={e=>setSize(Math.max(1,Math.min(50,Math.floor(+e.target.value)||1)))}/></div>
    <fieldset className={s.pack}><legend>What to look for</legend>{FOCUS.map(k=><label key={k}><input type="checkbox" checked={on.includes(k)} onChange={()=>flip(k)}/>{behavior(k).name}</label>)}</fieldset>
    <p className="hint">Calls are picked at random, and each call is reviewed once.</p>{said&&<p role="alert">{said}</p>}
    <div className={s.go}><span>{waiting?`${plural(n,'call')}${n<size?`, all that’s waiting`:''}. About ${minutes(n,on.length,mode)} minutes. Costs nothing.`:'No calls are waiting.'}</span><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={!waiting||busy} onClick={()=>void go()}>{busy?'Starting':'Start'}</button></div></Dialog>;
}
function Wipe({close,done}:{close:()=>void;done:()=>Promise<void>}){
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[said,setSaid]=useState('');
  const go=async()=>{setBusy(true);try{await ask({action:'forgetAll',confirm:'DELETE'});await done()}catch(e){setSaid(words(e));setBusy(false)}};
  return <Dialog label="Delete all calibration data" close={close}><p>This deletes every answer, note and saved AI result on this page. Your calls, contacts and appointments aren’t touched. It can’t be undone.</p>
    <label>Type DELETE to confirm <input value={text} onChange={e=>setText(e.target.value)} autoComplete="off"/></label>{said&&<p role="alert">{said}</p>}
    <div className={s.go}><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={text!=='DELETE'||busy} onClick={()=>void go()}>Delete everything</button></div></Dialog>;
}
function Keys({close}:{close:()=>void}){
  const k:[string,string][]=[['Y  N  U','Happened, didn’t, unsure'],['I  X','Not enough to tell, doesn’t apply'],['↑  ↓','Previous or next behavior'],['←  →','Previous or next call'],['Enter','Next, then lock'],['L','Lock and compare'],['Z','Undo'],['Space','Play or pause']];
  return <Dialog label="Keyboard shortcuts" close={close}><dl className={s.keys}>{k.map(([a,t])=><div key={a}><dt>{a}</dt><dd>{t}</dd></div>)}</dl><p className="hint">Clicking a line in the call answers “It happened” with that line as the evidence.</p><button className="btn" onClick={close}>Close</button></Dialog>;
}
