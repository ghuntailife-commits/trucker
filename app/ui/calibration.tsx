'use client';
// AI Calibration: George checks what the AI says about a call against his own reading of it. PROTOTYPE on made-up calls.
// It reads nothing from Dispatch, saves only to this browser, and never asks an AI. Shown in the demo build only.
import { useCallback,useEffect,useMemo,useRef,useState,type ReactNode } from 'react';
import { cues,type Cue } from '../../src/reports/showInsights';
import { GATE,type Rate } from '../../src/coach/showValidation';
import { officialCheck } from '../../src/calibration/holdout';
import { PROPOSED,STATUS,VERDICT,WHY,behavior,callsNeeded,change,clearlyWorse,minutes,readiness,tally,verdict,type Answer,type Change,type Mode,type Pick,type Prediction,type Status,type Tally,type Verdict,type Why } from '../../src/calibration/score';
import { BATCH,DONE,FOCUS,HISTORY,HOLDOUT,HOLDOUT_ROWS,waitingOf,LATEST,POOL,VERSIONS,type DemoCall,type Done,type Mine,type Version } from '../../src/calibration/demo';
import s from './calibration.module.css';

type Tab='overview'|'review'|'accuracy'|'versions';
type Preview='ready'|'empty'|'loading'|'error';
type Batch={id:string;name:string;mode:Mode;pick:Pick;behaviors:Cue[];calls:string[]};
type Work={batches:Batch[];batch:string;done:Record<string,Done>;locked:string[];later:Record<string,Done>;flags:string[];skipped:string[];open:Record<string,string>};
const CALLS=new Map([...BATCH,...HISTORY.map(h=>h.call),...POOL].map(c=>[c.id,c]));
const START:Work={batch:'one',done:DONE,locked:['b1','b2','b3'],later:{},flags:['b2'],skipped:[],open:{},batches:[
  {id:'one',name:'Appointment basics',mode:'blind',pick:'random',behaviors:FOCUS,calls:BATCH.map(c=>c.id)},
  {id:'two',name:'Quick check',mode:'assisted',pick:'random',behaviors:FOCUS,calls:POOL.slice(0,5).map(c=>c.id)}]};
const KEY='dispatch-calibration-demo-1',GOAL=5;
const load=():Work=>{try{const w=JSON.parse(localStorage.getItem(KEY)??'null') as Work|null;return w?.batches?w:START}catch{return START}};

const pct=(n:number|null)=>n==null?'—':Math.round(n*100)+'%';
const range=(r:Rate)=>r.value==null?'':`${Math.round(r.lo*100)}–${Math.round(r.hi*100)}`;
const clock=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const plural=(n:number,w:string)=>n+' '+w+(n===1?'':'s');
const NONE:Prediction={state:'unknown',turns:[]};
const aiOf=(c:DemoCall,k:Cue,v:Version=LATEST)=>c.ai[v]?.[k]??NONE;

type Obs={call:DemoCall;key:Cue;mine:Mine;mode:Mode;pick:Pick};
/** Every finished judgment: the made-up history plus whatever was just reviewed here. First answers only. */
function observations(w:Work):Obs[]{
  const now=w.batches.flatMap(b=>b.calls.filter(id=>w.locked.includes(id)).flatMap(id=>b.behaviors.flatMap(key=>{const mine=w.done[id]?.[key];return mine?[{call:CALLS.get(id)!,key,mine,mode:b.mode,pick:b.pick}]:[]})));
  return [...HISTORY.flatMap(h=>FOCUS.map(key=>({call:h.call,key,mine:h.mine[key]!,mode:h.mode,pick:h.pick}))),...now];
}
const score=(o:Obs[],v:Version=LATEST)=>tally(o.map(x=>({mine:x.mine,ai:aiOf(x.call,x.key,v)})));
const counts=(o:Obs[],a:Version='v3',b:Version=LATEST)=>{
  const c:Record<Change,Obs[]>={improved:[],regressed:[],lost:[],unknown:[],same:[]};
  for(const x of o){const k=change(x.mine,aiOf(x.call,x.key,a),aiOf(x.call,x.key,b));if(k)c[k].push(x)}
  return c;
};
// Practice from other batches comes from other people, so nobody in the check had been seen before it.
const CHECK=officialCheck(HOLDOUT,LATEST,HOLDOUT_ROWS,[...HISTORY.filter(h=>h.pick!=='holdout').map(h=>h.call),...BATCH].map(c=>waitingOf(c).household));
/** The finished official check, or nothing. Practice, examples and assisted reviews never get in. */
const official=(o:Obs[])=>CHECK.state==='complete'?o.filter(x=>x.mode==='blind'&&x.pick==='holdout'):[];
const worse=(c:Record<Change,Obs[]>)=>clearlyWorse(c.improved.length,c.regressed.length+c.lost.length);
function standing(o:Obs[],key:Cue){
  const mine=official(o).filter(x=>x.key===key),t=score(mine),c=counts(mine);
  return {t,c,status:readiness(t,{official:CHECK.state==='complete',regressed:worse(c)})};
}

const Icon=({d}:{d:string})=><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const I={check:'M5 12.5l4.5 4.5L19 7.5',x:'M6 6l12 12M18 6L6 18',q:'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01',flag:'M5 21V4h12l-2 4 2 4H5',skip:'M5 5l8 7-8 7zM18 5v14',lock:'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',play:'M7 5l12 7-12 7z',pause:'M8 5v14M16 5v14',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',undo:'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',up:'M12 19V5M6 11l6-6 6 6',down:'M12 5v14M6 13l6 6 6-6',dot:'M12 12h.01',link:'M14 7a5 5 0 0 1 0 10M10 17A5 5 0 0 1 10 7M8 12h8'};
const LOOK:Record<Status,[string,string]>={none:['quiet',I.dot],practice:['quiet',I.lock],few:['quiet',I.q],work:['bad',I.x],validating:['info',I.eye],consider:['good',I.check],approved:['good',I.lock],regressed:['bad',I.down]};
const Chip=({status}:{status:Status})=><span className={s.chip+' '+s[LOOK[status][0]]}><Icon d={LOOK[status][1]}/>{STATUS[status].label}</span>;
const VLOOK:Record<Verdict,[string,string]>={correct:['good',I.check],negative:['good',I.check],evidence:['warn',I.link],false:['bad',I.x],missed:['bad',I.x],unknown:['quiet',I.q],excluded:['quiet',I.dot]};
const VChip=({v}:{v:Verdict})=><span className={s.chip+' '+s[VLOOK[v][0]]}><Icon d={VLOOK[v][1]}/>{VERDICT[v].label}</span>;
const ANSWER:Record<Answer,string>={yes:'It happened',no:'It didn’t',unsure:'Unsure',insufficient:'Not enough to tell',na:'Doesn’t apply'};
const aiWords=(p:Prediction)=>p.state==='yes'?'It happened':p.state==='no'?'It didn’t':'Couldn’t tell';

export function CalibrationPage(){
  const [w,setW]=useState<Work>(START),[tab,setTab]=useState<Tab>('overview'),[preview,setPreview]=useState<Preview>('ready');
  const [picking,setPicking]=useState(false),[help,setHelp]=useState(false),[drill,setDrill]=useState<{key:Cue;show:Verdict|'all'}|null>(null);
  const past=useRef<Work[]>([]),ready=useRef(false),[undos,setUndos]=useState(0);
  useEffect(()=>{setW(load());ready.current=true},[]);
  useEffect(()=>{if(ready.current)try{localStorage.setItem(KEY,JSON.stringify(w))}catch{/* the prototype still works without it */}},[w]);
  const save=useCallback((f:(w:Work)=>Work,undoable=true)=>setW(now=>{const next=f(now);if(undoable&&next!==now){past.current=[...past.current.slice(-39),now];setUndos(past.current.length)}return next}),[]);
  // Locking is final: nothing done before it can be undone afterward.
  const seal=useCallback((f:(w:Work)=>Work)=>{past.current=[];setUndos(0);setW(f)},[]);
  const undo=useCallback(()=>{const last=past.current.pop();if(last)setW(last);setUndos(past.current.length)},[]);
  const obs=useMemo(()=>preview==='empty'?[]:observations(w),[w,preview]);
  const start=(b:Batch)=>{save(x=>({...x,batches:[b,...x.batches],batch:b.id}),false);setPicking(false);setPreview('ready');setTab('review')};
  const resume=(id:string)=>{save(x=>({...x,batch:id}),false);setTab('review')};
  const reset=()=>{past.current=[];setUndos(0);setW(START)};
  const tabs:[Tab,string][]=[['overview','Overview'],['review','Review'],['accuracy','Accuracy'],['versions','Versions']];
  return <main className={s.page} data-tab={tab}>
    <header className={s.top}>
      <nav className={s.tabs} aria-label="AI Calibration">{tabs.map(([k,l])=><button key={k} aria-current={tab===k?'page':undefined} onClick={()=>setTab(k)}>{l}</button>)}</nav>
      <span className={s.private}><Icon d={I.lock}/>Only you can see this</span>
      <label className={s.preview}>Prototype shows <select value={preview} onChange={e=>setPreview(e.target.value as Preview)}><option value="ready">Made-up reviews</option><option value="empty">First day, nothing yet</option><option value="loading">Loading</option><option value="error">Couldn’t load</option></select></label>
    </header>
    {preview==='loading'?<Loading/>:preview==='error'?<div className={s.state} role="alert"><h2>Your reviews couldn’t load</h2><p>Nothing was lost. Every answer is saved as you go.</p><button className="btn primary" onClick={()=>setPreview('ready')}>Try again</button></div>
    :tab==='overview'?<Overview w={w} obs={obs} empty={preview==='empty'} resume={resume} pick={()=>setPicking(true)} open={(key)=>{setDrill({key,show:'all'});setTab('accuracy')}} reset={reset}/>
    :tab==='review'?preview==='empty'?<Empty title="No calls to review yet" text="Pick a small batch. Five calls take about 12 minutes." action={<button className="btn primary" onClick={()=>setPicking(true)}>Start a batch</button>}/>:<Review w={w} save={save} seal={seal} undo={undo} canUndo={undos>0} pick={()=>setPicking(true)} help={()=>setHelp(true)} blocked={picking||help} resume={resume}/>
    :preview==='empty'?<Empty title={tab==='accuracy'?'No scores yet':'Nothing to compare yet'} text={tab==='accuracy'?'Accuracy appears after your first blind review. Real scores need at least 20 calls where a behavior happened and 20 where it didn’t.':'Versions are compared on calls you’ve already judged. Finish a blind batch first.'} action={<button className="btn primary" onClick={()=>setPicking(true)}>Start a batch</button>}/>
    :tab==='accuracy'?<Accuracy obs={obs} drill={drill} setDrill={setDrill}/>:<Versions obs={obs}/>}
    {picking&&<NewBatch close={()=>setPicking(false)} start={start} used={new Set(w.batches.flatMap(b=>b.calls))}/>}
    {help&&<Keys close={()=>setHelp(false)}/>}
  </main>;
}
const Empty=({title,text,action}:{title:string;text:string;action?:ReactNode})=><div className={s.state}><h2>{title}</h2><p>{text}</p>{action}</div>;
const Loading=()=><div className={s.loading} role="status" aria-label="Loading your reviews">{Array.from({length:7},(_,i)=><i key={i}/>)}</div>;

/* ---------- Overview ---------- */
const isDone=(w:Work,b:Batch,id:string)=>w.locked.includes(id)||(b.mode==='assisted'&&b.behaviors.every(k=>w.done[id]?.[k]));
const left=(w:Work,b:Batch)=>b.calls.filter(id=>!isDone(w,b,id));
function Overview({w,obs,empty,resume,pick,open,reset}:{w:Work;obs:Obs[];empty:boolean;resume:(id:string)=>void;pick:()=>void;open:(k:Cue)=>void;reset:()=>void}){
  const b=w.batches.find(x=>x.id===w.batch)??w.batches[0],rest=left(w,b),today=Math.min(GOAL,b.calls.length-rest.length);
  const rows=FOCUS.map(key=>({key,...standing(obs,key)})),ready=rows.filter(r=>r.status==='consider').length,blind=new Set(official(obs).map(o=>o.call.id)).size;
  const order:Status[]=['regressed','work','consider','validating','few','practice','none','approved'];
  rows.sort((a,z)=>order.indexOf(a.status)-order.indexOf(z.status));
  const others=cues.filter(c=>!FOCUS.includes(c[0]));
  return <div className={s.over}>
    <section className={s.now}>
      <div className={s.ring} style={{'--p':(empty?0:today/GOAL)*360+'deg'} as React.CSSProperties} role="img" aria-label={`${empty?0:today} of ${GOAL} calls today`}><b>{empty?0:today}</b><span>of {GOAL} today</span></div>
      <div className={s.nowText}>{empty?<><h2>Start with five calls</h2><p>You read a call, say what happened, and lock your answers. Only then do you see what the AI said.</p></>:rest.length?<><h2>{b.name}</h2><p>{plural(rest.length,'call')} left, about {minutes(rest.length,b.behaviors.length,b.mode)} minutes. {b.mode==='blind'?'Blind: the AI’s answers stay hidden until you lock yours.':'Assisted: you see the AI’s answers as you go.'}</p></>:<><h2>{b.name} is finished</h2><p>Start another batch, or look at where the AI slipped.</p></>}</div>
      <div className={s.nowActs}>{!empty&&rest.length>0&&<button className="btn primary" onClick={()=>resume(b.id)}>Pick up at {CALLS.get(rest[0])!.name}</button>}<button className={'btn'+(empty||!rest.length?' primary':'')} onClick={pick}>Start a batch</button></div>
    </section>
    <section className={s.block}>
      <div className={s.head}><h2>Can the AI be trusted, one behavior at a time</h2><p>{empty?'Nothing has been judged yet.':`From one official check: ${blind} people picked at random, never reviewed before, all judged blind before anything was scored. ${ready?plural(ready,'behavior')+' could be considered.':'None can be considered yet.'} Nothing is on for agents.`}</p></div>
      <div className={s.scroll}><table className={s.table}><thead><tr><th>Behavior</th><th>Standing</th><th>Answered examples <small>goal {PROPOSED.yes} each</small></th><th className={s.num}>Right when it says yes</th><th className={s.num}>Found when it answered</th><th className={s.num}>Found, all calls</th><th className={s.num}>Couldn’t tell</th></tr></thead>
        <tbody>{rows.map(({key,t,status})=><tr key={key}><td><button className={s.name} onClick={()=>open(key)} disabled={empty}>{behavior(key).name}</button></td><td><Chip status={status}/></td><td><Meter yes={t.judgedYes} no={t.judgedNo}/></td><td className={s.num}><Num r={t.precision}/></td><td className={s.num}><Num r={t.recall}/></td><td className={s.num}><Num r={t.caught}/></td><td className={s.num}><span className={(t.unknownRate.value??0)>GATE.unknown?s.over20:undefined}>{pct(t.unknownRate.value)}</span></td></tr>)}</tbody></table></div>
      <details className={s.others}><summary>{others.length} behaviors not evaluated yet</summary><p>{others.map(c=>c[2]).join(' · ')}</p></details>
    </section>
    {!empty&&<section className={s.block}><div className={s.head}><h2>Your batches</h2></div>
      <ul className={s.batches}>{w.batches.map(x=>{const n=left(w,x).length;return <li key={x.id}><button onClick={()=>resume(x.id)}><b>{x.name}</b><span>{x.mode==='blind'?'Blind':'Assisted'} · {x.pick==='random'?'practice, random calls':'practice, picked to find examples'}</span><i className={s.bar}><i style={{width:(x.calls.length-n)/x.calls.length*100+'%'}}/></i><em>{x.calls.length-n} of {x.calls.length}</em></button></li>})}</ul>
      <button className="linkish" onClick={reset}>Reset the prototype</button></section>}
  </div>;
}
const Num=({r}:{r:Rate})=><span className={s.fig}>{pct(r.value)}<small>{range(r)}</small></span>;
const Meter=({yes,no}:{yes:number;no:number})=><span className={s.meter} title={`The AI gave an answer on ${yes} calls where it happened and ${no} where it didn’t`}>{([['yes',yes,PROPOSED.yes],['no',no,PROPOSED.no]] as const).map(([k,n,goal])=><span key={k}><i><i data-full={n>=goal||undefined} style={{width:Math.min(1,n/goal)*100+'%'}}/></i>{n} {k}</span>)}</span>;

/* ---------- Review ---------- */
function Review({w,save,seal,undo,canUndo,pick,help,blocked,resume}:{w:Work;save:(f:(w:Work)=>Work,undoable?:boolean)=>void;seal:(f:(w:Work)=>Work)=>void;undo:()=>void;canUndo:boolean;pick:()=>void;help:()=>void;blocked:boolean;resume:(id:string)=>void}){
  const b=w.batches.find(x=>x.id===w.batch)??w.batches[0],id=w.open[b.id]??left(w,b)[0]??b.calls[0],c=CALLS.get(id)!;
  const [n,setN]=useState(0),[focus,setFocus]=useState(false),[queue,setQueue]=useState(false),[filter,setFilter]=useState('all');
  const locked=w.locked.includes(id),blind=b.mode==='blind',revealed=!blind||locked,done=w.done[id]??{},later=w.later[id]??{};
  const key=b.behaviors[Math.min(n,b.behaviors.length-1)],mine=(locked?later[key]:undefined)??done[key],[changing,setChanging]=useState(false);
  const all=b.behaviors.every(k=>done[k]),pos=b.calls.indexOf(id),finished=left(w,b).length===0;
  const audio=useAudio(c),box=useRef<HTMLDivElement>(null);
  const go=useCallback((to:string)=>{save(x=>({...x,open:{...x.open,[b.id]:to}}),false);setN(0);setChanging(false);setQueue(false)},[b.id,save]);
  useEffect(()=>{box.current?.scrollTo({top:0})},[id]);
  useEffect(()=>{setN(0);setChanging(false)},[b.id]);
  const editable=!locked||changing;
  const put=(m:Mine)=>save(x=>{const at=locked?'later':'done';return {...x,open:{...x.open,[b.id]:id},[at]:{...x[at],[id]:{...x[at][id],[key]:m}}}});
  const step=(d:number)=>{setN(v=>Math.max(0,Math.min(b.behaviors.length-1,v+d)));setChanging(false)};
  // On to the next one still to answer, coming back around for any passed over.
  const onward=()=>{const N=b.behaviors.length,i=Array.from({length:N-1},(_,j)=>(n+1+j)%N).find(j=>!done[b.behaviors[j]]);if(i!=null)setN(i);setChanging(false)};
  const back=useRef(false),takeBack=()=>{back.current=true;undo()};
  useEffect(()=>{if(!back.current)return;back.current=false;const i=b.behaviors.findIndex(k=>!w.done[id]?.[k]);if(i>=0)setN(i)},[w,b,id]);
  const answer=(a:Answer)=>{if(!editable)return;put({...mine,answer:a,turns:a==='yes'?mine?.turns??[]:[]});if(a!=='yes'&&!locked)onward()};
  const line=(t:number)=>{if(!editable)return;const had=mine?.answer==='yes'?mine.turns:[],turns=had.includes(t)?had.filter(x=>x!==t):[...had,t].sort((p,q)=>p-q).slice(-4);put({...mine,answer:'yes',turns})};
  const lock=()=>{if(!all||locked)return;seal(x=>({...x,locked:[...x.locked,id],open:{...x.open,[b.id]:id}}));const bad=b.behaviors.findIndex(k=>['false','missed','evidence'].includes(verdict(done[k]!,aiOf(c,k))));setN(Math.max(0,bad))};
  const next=()=>{const todo=b.calls.filter(x=>x!==id&&!isDone(w,b,x)&&!w.skipped.includes(x)),after=todo.find(x=>b.calls.indexOf(x)>pos)??todo[0]??b.calls.find(x=>x!==id&&!isDone(w,b,x));if(after)go(after);else if(pos<b.calls.length-1)go(b.calls[pos+1])};
  const toggle=(k:'flags'|'skipped')=>save(x=>({...x,[k]:x[k].includes(id)?x[k].filter(y=>y!==id):[...x[k],id]}),false);
  const skip=()=>{if(!w.skipped.includes(id))toggle('skipped');next()};
  const act=useRef<(e:KeyboardEvent)=>void>(()=>{});
  act.current=e=>{
    const el=e.target as HTMLElement,typing=/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName);
    if(blocked||typing||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||document.querySelector('.modal-bg,dialog[open]'))return;
    const k=e.key.toLowerCase(),onButton=!!el?.closest?.('button,summary,a');
    if((k===' '||k==='enter')&&onButton)return;
    const map:Record<string,()=>void>={y:()=>answer('yes'),n:()=>answer('no'),u:()=>answer('unsure'),i:()=>answer('insufficient'),x:()=>answer('na'),j:()=>step(1),arrowdown:()=>step(1),k:()=>step(-1),arrowup:()=>step(-1),arrowright:()=>pos<b.calls.length-1&&go(b.calls[pos+1]),arrowleft:()=>pos>0&&go(b.calls[pos-1]),l:lock,enter:()=>blind&&!locked?all?lock():onward():n<b.behaviors.length-1?step(1):all&&next(),f:()=>toggle('flags'),s:skip,z:takeBack,' ':audio.toggle,h:()=>setFocus(v=>!v),'?':help,escape:()=>{setChanging(false);setQueue(false);setFocus(false)}};
    // Working by keyboard: a tab or button clicked earlier shouldn't swallow the next Enter.
    if(map[k]){e.preventDefault();if(onButton&&!el.closest('[data-keep]'))(document.activeElement as HTMLElement|null)?.blur();map[k]()}
  };
  useEffect(()=>{const f=(e:KeyboardEvent)=>act.current(e);window.addEventListener('keydown',f);return ()=>window.removeEventListener('keydown',f)},[]);
  const ai=aiOf(c,key),shown=b.calls.filter(x=>filter==='all'||(filter==='todo'?!isDone(w,b,x):filter==='done'?isDone(w,b,x):w.flags.includes(x)));
  const marks=(i:number)=>({you:!!mine&&mine.answer==='yes'&&mine.turns.includes(i),ai:revealed&&(!blind||locked)&&ai.turns.includes(i)});
  // After the reveal, bring the lines in question into view.
  useEffect(()=>{if(locked)box.current?.querySelector('[data-ai],[data-you]')?.scrollIntoView({block:'center'})},[locked,key,id]);
  const agree=()=>{if(ai.state==='unknown')return;put({answer:ai.state,turns:ai.turns});onward()};
  // A mouse click shouldn't leave the button focused, or Enter would press it again instead of moving on.
  const unfocus=(e:React.MouseEvent)=>{if((e.target as HTMLElement).closest('button')){e.preventDefault();(document.activeElement as HTMLElement|null)?.blur()}};
  return <div className={s.review+(focus?' '+s.focus:'')} onMouseDown={unfocus}>
    <aside className={s.queue+(queue?' '+s.showq:'')} aria-label="Calls to review">
      <div className={s.qhead}><label className={s.pickb}><select aria-label="Batch" value={b.id} onChange={e=>resume(e.target.value)}>{w.batches.map(x=><option key={x.id} value={x.id}>{x.name} ({x.mode})</option>)}</select></label>
        <div className={s.prog}><i className={s.bar}><i style={{width:(b.calls.length-left(w,b).length)/b.calls.length*100+'%'}}/></i><span>{b.calls.length-left(w,b).length} of {b.calls.length} done · {left(w,b).length?`${minutes(left(w,b).length,b.behaviors.length,b.mode)} min left`:'finished'}</span></div>
        <div className="seg mini" role="group" aria-label="Show">{([['all','All'],['todo','To do'],['done','Done'],['flag','Flagged']] as const).map(([k,l])=><button key={k} className={filter===k?'on':''} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{l}</button>)}</div></div>
      <ol className={s.calls}>{shown.map(x=>{const q=CALLS.get(x)!,ok=isDone(w,b,x),some=b.behaviors.filter(k=>w.done[x]?.[k]).length;return <li key={x}><button aria-current={x===id?'true':undefined} onClick={()=>go(x)}>
        <span className={s.tick} data-on={ok||undefined}>{ok&&<Icon d={I.check}/>}</span><span><b>{q.name}</b><small>{q.day} · {clock(q.secs)}{q.quality!=='Clear'?' · some gaps':''}</small></span>
        <em>{w.flags.includes(x)&&<span title="Flagged" aria-label="Flagged" className={s.flagged}><Icon d={I.flag}/></span>}{!ok&&w.skipped.includes(x)?'Later':!ok&&some?`${some}/${b.behaviors.length}`:''}</em></button></li>})}
        {!shown.length&&<li className={s.none}>No calls here.</li>}</ol>
      <button className="btn" onClick={pick}>Start a batch</button>
    </aside>
    <section className={s.call} aria-label={c.name}>
      <div className={s.chead}><div><h2>{c.name}<span className={s.of}> {pos+1} of {b.calls.length}</span></h2><p>{c.day} · {c.notice} · {clock(c.secs)}{revealed&&all?` · ${c.shown?'They showed':'They didn’t show'}`:''}</p></div>
        <div className={s.ctools}><button className={'iconbtn '+s.qbtn} onClick={()=>setQueue(!queue)} aria-expanded={queue} aria-label="Show the list of calls"><Icon d="M4 6h16M4 12h16M4 18h10"/></button>
          <button className="iconbtn" disabled={pos<1} onClick={()=>go(b.calls[pos-1])} aria-label="Previous call" title="Previous call (←)"><Icon d={I.left}/></button><button className="iconbtn" disabled={pos>=b.calls.length-1} onClick={()=>go(b.calls[pos+1])} aria-label="Next call" title="Next call (→)"><Icon d={I.right}/></button>
          <button className={'iconbtn '+(w.flags.includes(id)?s.on:'')} aria-pressed={w.flags.includes(id)} onClick={()=>toggle('flags')} aria-label="Flag for a closer look" title="Flag for a closer look (F)"><Icon d={I.flag}/></button>
          <button className="iconbtn" disabled={!canUndo} onClick={takeBack} aria-label="Undo" title="Undo (Z)"><Icon d="M4 9h11a5 5 0 0 1 0 10H9M8 5L4 9l4 4"/></button>
          <button className={'btn '+s.wide} onClick={()=>setFocus(!focus)} aria-pressed={focus} title="Hide the list (H)">{focus?'Show list':'Focus'}</button><button className={'btn '+s.wide} onClick={help} title="Keyboard shortcuts (?)">Keys</button></div></div>
      <Player c={c} a={audio}/>
      <div data-keep className={s.lines} ref={box}><Transcript c={c} marks={marks} on={editable?line:undefined} at={audio.on||audio.at>0?audio.at:null} seek={audio.seek}/></div>
    </section>
    <aside data-keep className={s.judge} aria-label="Your assessment">
      <div className={s.jhead}><span>{locked?'You and the AI':blind?'What happened on this call':'Check the AI’s answers'}</span><span className={s.mode}><Icon d={blind?I.lock:I.eye}/>{blind?locked?'Locked':'Blind':'Assisted'}</span></div>
      <div className={s.pager}>{b.behaviors.map((k,i)=><button key={k} data-done={done[k]?true:undefined} aria-current={k===key?'true':undefined} aria-label={`${behavior(k).name}${done[k]?', answered':''}`} onClick={()=>{setN(i);setChanging(false)}}/>)}</div>
      <ol className={s.items}>{b.behaviors.map((k,i)=>{const a=done[k],on=k===key,v=a&&revealed?verdict(a,aiOf(c,k)):null;return <li key={k} data-on={on||undefined}>
        <button className={s.item} aria-expanded={on} onClick={()=>{setN(i);setChanging(false)}}><span>{behavior(k).name}</span>{v&&locked?<VChip v={v}/>:a?<em>{ANSWER[a.answer]}{a.answer==='yes'&&a.turns.length?` · ${plural(a.turns.length,'line')}`:''}</em>:!blind?<em className={s.aiword}>AI: {aiWords(aiOf(c,k)).toLowerCase()}</em>:<em className={s.todo}>To do</em>}</button>
        {on&&<div className={s.body}><p>{behavior(k).definition}</p>
          {revealed&&<Compare mine={done[k]} later={later[k]} ai={ai} v={v} locked={locked}/>}
          {!locked&&!blind&&ai.state!=='unknown'&&<button className={'btn primary '+s.agree} onClick={agree}>AI is right</button>}
          {editable?<><div className={s.answers} role="group" aria-label={behavior(k).name}>{(['yes','no','unsure'] as const).map(x=><button key={x} data-a={x} aria-pressed={mine?.answer===x} onClick={()=>answer(x)}>{ANSWER[x]}<kbd>{x[0].toUpperCase()}</kbd></button>)}</div>
            <div className={s.less}>{(['insufficient','na'] as const).map(x=><button key={x} aria-pressed={mine?.answer===x} onClick={()=>answer(x)}>{ANSWER[x]}</button>)}</div>
            {mine?.answer==='yes'&&<p className={s.tip}>{mine.turns.length?`Marked ${mine.turns.length===1?'line':'lines'} ${mine.turns.join(', ')}.`:'Tap the lines that show it.'}</p>}</>
          :<button className="linkish" onClick={()=>setChanging(true)}>Change my answer</button>}
          {revealed&&v&&(v==='false'||v==='missed'||v==='evidence'||v==='unknown'||done[k]?.why)&&<Explain mine={done[k]!} set={m=>save(x=>({...x,done:{...x.done,[id]:{...x.done[id],[k]:m}}}))}/>}
        </div>}</li>})}</ol>
      <div className={s.foot}>{blind&&!locked?<><button className="btn primary" disabled={!all} onClick={lock} title="Lock and compare (L)"><Icon d={I.lock}/>{all?'Lock and compare':`${b.behaviors.filter(k=>!done[k]).length} left to answer`}</button><button className="btn" onClick={skip} title="Come back to it (S)">Skip for now</button></>
        :finished?<Finished w={w} b={b} pick={pick}/>:<button className="btn primary" onClick={next} disabled={!all}>{all?'Next call':`${b.behaviors.filter(k=>!done[k]).length} left to check`}</button>}</div>
    </aside>
  </div>;
}
function Compare({mine,later,ai,v,locked}:{mine?:Mine;later?:Mine;ai:Prediction;v:Verdict|null;locked:boolean}){
  const at=(t:number[])=>t.length?<small>line{t.length>1?'s':''} {t.join(', ')}</small>:null;
  return <div className={s.compare}>{mine&&<div data-who="you"><span>You</span><b>{ANSWER[mine.answer]}</b>{at(mine.turns)}</div>}<div data-who="ai"><span>AI</span><b>{aiWords(ai)}</b>{at(ai.turns)}</div>
    {later&&<div data-who="later"><span>You, after</span><b>{ANSWER[later.answer]}</b>{at(later.turns)}</div>}{v&&locked&&<p>{VERDICT[v].plain}{later?' Your first answer is the one that’s scored.':''}</p>}</div>;
}
function Explain({mine,set}:{mine:Mine;set:(m:Mine)=>void}){
  return <div className={s.why}><span>What went wrong? <small>Optional</small></span><div>{WHY.map(x=><button key={x} aria-pressed={mine.why===x} onClick={()=>set({...mine,why:mine.why===x?undefined:x as Why})}>{x}</button>)}</div>
    <textarea aria-label="Your reasoning" rows={2} maxLength={300} placeholder="Add a note. Leave out names and numbers." value={mine.note??''} onChange={e=>set({...mine,note:e.target.value||undefined})}/></div>;
}
function Finished({w,b,pick}:{w:Work;b:Batch;pick:()=>void}){
  const v=b.calls.flatMap(id=>b.behaviors.map(k=>w.done[id]?.[k]?verdict(w.done[id][k]!,aiOf(CALLS.get(id)!,k)):'excluded')),n=(...x:Verdict[])=>v.filter(y=>x.includes(y)).length;
  return <div className={s.fin}><b>Batch finished</b><p>{b.mode==='blind'?`The AI matched you on ${n('correct','negative')} of ${v.length}. It said yes wrongly ${n('false')} times, missed ${n('missed')}, and couldn’t tell on ${n('unknown')}.`:`You checked ${v.length} answers. These count as agreement, not accuracy.`}</p><button className="btn primary" onClick={pick}>Start another batch</button></div>;
}
function Transcript({c,marks,on,at,seek}:{c:DemoCall;marks:(turn:number)=>{you?:boolean;ai?:boolean};on?:(turn:number)=>void;at?:number|null;seek?:(n:number)=>void}){
  const playing=at==null?-1:c.lines.findLastIndex(l=>l.at<=at);
  return <ol className={s.talk}>{c.lines.map((l,i)=>{const m=marks(i+1);return <li key={i} data-agent={l.agent||undefined} data-you={m.you||undefined} data-ai={m.ai||undefined} data-now={i===playing||undefined}>
    {seek?<button className={s.time} onClick={()=>seek(l.at)} aria-label={`Play from ${clock(l.at)}`}>{clock(l.at)}</button>:<span className={s.time}>{clock(l.at)}</span>}
    <button className={s.say} disabled={!on} aria-pressed={on?!!m.you:undefined} onClick={()=>on?.(i+1)}><span className={s.who}><em>{i+1}</em>{l.agent?'Agent':'Client'}{m.you&&<i>You</i>}{m.ai&&<i data-ai>AI</i>}</span>{l.text}</button></li>})}</ol>;
}
type Audio={at:number;on:boolean;speed:number;toggle:()=>void;seek:(n:number)=>void;setSpeed:(n:number)=>void};
/** Moves the clock and the highlighted line. There is no sound: the calls are made up. */
function useAudio(c:DemoCall):Audio{
  const [at,setAt]=useState(0),[on,setOn]=useState(false),[speed,setSpeed]=useState(1.5);
  useEffect(()=>{setAt(0);setOn(false)},[c.id]);
  useEffect(()=>{if(!on)return;const t=setInterval(()=>setAt(v=>v+.25*speed),250);return ()=>clearInterval(t)},[on,speed]);
  useEffect(()=>{if(at>=c.secs){setOn(false);setAt(0)}},[at,c.secs]);
  return {at,on,speed,setSpeed,toggle:()=>setOn(v=>!v),seek:n=>{setAt(n);setOn(true)}};
}
const Player=({c,a}:{c:DemoCall;a:Audio})=><div className={s.player}><button className="iconbtn" onClick={a.toggle} aria-label={a.on?'Pause':'Play the call'} title="Play or pause (space)"><Icon d={a.on?I.pause:I.play}/></button>
  <input type="range" min={0} max={c.secs} step={1} value={Math.min(c.secs,a.at)} onChange={e=>a.seek(+e.target.value)} aria-label="Position in the call"/><span className={s.pos}>{clock(a.at)} / {clock(c.secs)}</span>
  <select aria-label="Speed" value={a.speed} onChange={e=>a.setSpeed(+e.target.value)}>{[1,1.25,1.5,2].map(x=><option key={x} value={x}>{x}×</option>)}</select><small>No sound in the prototype</small></div>;

/* ---------- New batch ---------- */
function NewBatch({close,start,used}:{close:()=>void;start:(b:Batch)=>void;used:Set<string>}){
  const [mode,setMode]=useState<Mode>('blind'),[pick,setPick]=useState<Pick>('random'),[size,setSize]=useState(5),[on,setOn]=useState<Cue[]>(FOCUS),[about,setAbout]=useState<Cue>('recap');
  const [ai,setAi]=useState('any'),[outcome,setOutcome]=useState('any'),[quality,setQuality]=useState('any');
  const pool=useMemo(()=>POOL.filter(c=>!used.has(c.id)&&(pick==='random'||((ai==='any'||aiOf(c,about).state===ai)&&(outcome==='any'||(outcome==='show')===c.shown)&&(quality==='any'||c.quality===quality)))),[used,pick,ai,about,outcome,quality]);
  const fresh=new Set(POOL.filter(c=>!used.has(c.id)).map(c=>waitingOf(c).household)).size;
  const n=Math.min(size,pool.length),mixed=mode==='blind'&&pick==='targeted'?Math.ceil(n/2):0,flip=(k:Cue)=>setOn(v=>v.includes(k)?v.length>1?v.filter(x=>x!==k):v:FOCUS.filter(x=>x===k||v.includes(x)));
  useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',f);return ()=>window.removeEventListener('keydown',f)},[close]);
  const go=()=>{
    // A targeted blind batch mixes in other calls and doesn't say which are which, or the reason for picking gives away the answer.
    const chosen=pool.slice(0,n),extra=POOL.filter(c=>!used.has(c.id)&&!chosen.includes(c)).slice(0,mixed);
    const calls=[...chosen,...extra].sort((a,z)=>a.id<z.id?-1:1).map(c=>c.id),behaviors=pick==='targeted'&&!on.includes(about)?FOCUS.filter(k=>k===about||on.includes(k)):on;
    start({id:'n'+Date.now(),name:pick==='random'?'Random calls':'Examples: '+behavior(about).name.toLowerCase(),mode,pick,behaviors,calls});
  };
  return <div className="modal-bg" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className={'modal wide '+s.modal} role="dialog" aria-modal="true" aria-label="Start a batch"><h2>Start a batch</h2>
    <div className={s.choice}>{([['blind','Blind','You answer first. The AI’s answers, and whether they showed, stay hidden until you lock yours. This is what measures accuracy.'],['assisted','Assisted','You see the AI’s answers and check them. Faster, but it only measures whether you agree.']] as const).map(([k,l,t])=><button key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}><b>{l}</b><span>{t}</span></button>)}</div>
    <div className={s.choice}>{([['random','Random calls','A fair sample for practice. Doesn’t count toward a behavior’s standing.'],['targeted','Find examples','Goes looking for the calls you need. Scored on its own, never mixed in.']] as const).map(([k,l,t])=><button key={k} aria-pressed={pick===k} onClick={()=>setPick(k)}><b>{l}</b><span>{t}</span></button>)}</div>
    {pick==='targeted'&&<div className={s.filters}><label>Behavior<select value={about} onChange={e=>setAbout(e.target.value as Cue)}>{FOCUS.map(k=><option key={k} value={k}>{behavior(k).name}</option>)}</select></label>
      <label>The AI said<select value={ai} onChange={e=>setAi(e.target.value)}><option value="any">Anything</option><option value="yes">It happened</option><option value="no">It didn’t</option><option value="unknown">Couldn’t tell</option></select></label>
      <label>Appointment<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="any">Showed or not</option><option value="show">Showed</option><option value="no">Didn’t show</option></select></label>
      <label>Transcript<select value={quality} onChange={e=>setQuality(e.target.value)}><option value="any">Any</option><option value="Clear">Clear</option><option value="Some gaps">Some gaps</option></select></label></div>}
    <div className={s.size}><span>How many calls</span><div className="seg mini">{[5,10,20].map(x=><button key={x} className={size===x?'on':''} aria-pressed={size===x} onClick={()=>setSize(x)}>{x}</button>)}</div><input type="number" min={1} max={60} value={size} aria-label="Another number" onChange={e=>setSize(Math.max(1,Math.min(60,+e.target.value||1)))}/></div>
    <fieldset className={s.pack}><legend>What to look for</legend>{FOCUS.map(k=><label key={k}><input type="checkbox" checked={on.includes(k)} onChange={()=>flip(k)}/>{behavior(k).name}</label>)}</fieldset>
    {mode==='blind'&&pick==='targeted'&&<p className="hint">A few other calls are mixed in, and you won’t be told which, so the reason a call was picked can’t give away the answer.</p>}
    <p className={s.check}><Icon d={I.lock}/><span><b>Official check</b> {fresh} people nobody has reviewed are left, and it needs at least {PROPOSED.yes+PROPOSED.no}. {fresh<PROPOSED.yes+PROPOSED.no?'More calls have to come in first. ':''}It’s always blind and random, and shows no score until every call is locked.</span></p>
    <div className={s.go}><span>{pool.length?`${plural(n+mixed,'call')}${mixed?` (${mixed} mixed in)`:''}, about ${minutes(n+mixed,on.length,mode)} minutes. Uses saved AI answers, so it costs nothing.`:'No calls match. Loosen a filter.'}</span><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={!pool.length} onClick={go}>Start</button></div></div></div>;
}
function Keys({close}:{close:()=>void}){
  useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',f);return ()=>window.removeEventListener('keydown',f)},[close]);
  const k:[string,string][]=[['Y  N  U','Happened, didn’t, unsure'],['I  X','Not enough to tell, doesn’t apply'],['↑  ↓','Previous or next behavior'],['←  →','Previous or next call'],['Enter','Next, then lock'],['L','Lock and compare'],['S','Skip for now'],['F','Flag'],['Z','Undo'],['Space','Play or pause'],['H','Hide the list']];
  return <div className="modal-bg" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><h2>Keyboard shortcuts</h2><dl className={s.keys}>{k.map(([a,t])=><div key={a}><dt>{a}</dt><dd>{t}</dd></div>)}</dl><p className="hint">Clicking a line in the call answers “It happened” with that line as the evidence.</p><button className="btn" onClick={close} autoFocus>Close</button></div></div>;
}

/* ---------- Accuracy ---------- */
type Sample='holdout'|'random'|'targeted'|'assisted';
const SAMPLE:Record<Sample,[string,string]>={holdout:['Official check','This is the accuracy that counts: people nobody had reviewed, picked at random, all judged blind before any score.'],random:['Blind practice','You judged first, on random calls. Good for learning, but it doesn’t count toward a standing.'],targeted:['Blind examples','You judged first, but these calls were picked to find examples. The rates don’t describe normal calls.'],assisted:['Assisted','You saw the AI’s answer first, so this shows how often you agreed, not how accurate it is.']};
const inSample=(o:Obs,x:Sample)=>x==='assisted'?o.mode==='assisted':o.mode==='blind'&&o.pick===x;
type Col='name'|'precision'|'recall'|'unknown'|'n';
function Accuracy({obs,drill,setDrill}:{obs:Obs[];drill:{key:Cue;show:Verdict|'all'}|null;setDrill:(d:{key:Cue;show:Verdict|'all'}|null)=>void}){
  const [sample,setSample]=useState<Sample>('holdout'),[v,setV]=useState<Version>(LATEST),[sort,setSort]=useState<[Col,1|-1]>(['recall',1]);
  const mine=obs.filter(o=>inSample(o,sample)),t=score(mine,v),calls=new Set(mine.map(o=>o.call.id)).size;
  const rows=FOCUS.map(key=>{const o=mine.filter(x=>x.key===key);return {key,o,t:score(o,v)}}),val=(r:{key:Cue;t:Tally})=>({name:behavior(r.key).name,precision:r.t.precision.value??-1,recall:r.t.recall.value??-1,unknown:r.t.unknownRate.value??-1,n:r.t.judgedYes})[sort[0]];
  rows.sort((a,z)=>{const p=val(a),q=val(z);return (p<q?-1:p>q?1:0)*sort[1]});
  const H=({c,children,num}:{c:Col;children:ReactNode;num?:boolean})=><th className={num?s.num:undefined} aria-sort={sort[0]===c?sort[1]>0?'ascending':'descending':'none'}><button onClick={()=>setSort([c,sort[0]===c?-sort[1] as 1|-1:1])}>{children}{sort[0]===c&&<span aria-hidden>{sort[1]>0?' ↑':' ↓'}</span>}</button></th>;
  const totals:[string,ReactNode,string?][]=[['Calls judged',calls],['Judgments',t.reviewed],['False positives',t.fp,'bad'],['Missed',t.fn,'bad'],['Correct no',t.tn],['AI couldn’t tell',pct(t.unknownRate.value),(t.unknownRate.value??0)>GATE.unknown?'bad':undefined],['Right lines cited',pct(t.evidence.value)],['You couldn’t say',pct(t.reviewed?t.excluded/t.reviewed:null)]];
  return <div className={s.acc}>
    <div className={s.filterbar}><div className="seg mini" role="group" aria-label="Which reviews">{(Object.keys(SAMPLE) as Sample[]).map(x=><button key={x} className={sample===x?'on':''} aria-pressed={sample===x} onClick={()=>setSample(x)}>{SAMPLE[x][0]}</button>)}</div>
      <label>AI version<select value={v} onChange={e=>setV(e.target.value as Version)}>{[...VERSIONS].reverse().map(x=><option key={x.id} value={x.id}>{x.name}, {x.day}</option>)}</select></label><p>{SAMPLE[sample][1]}</p></div>
    <dl className={s.totals}>{totals.map(([l,x,tone])=><div key={l}><dt>{l}</dt><dd data-tone={tone}>{x}</dd></div>)}</dl>
    <section className={s.block}><div className={s.head}><h2>Accuracy by behavior</h2><p>There’s no single score on purpose: a good one here can’t vouch for a bad one there. Bars show the 95% range, and the tick is the bar to pass.</p></div>
      <div className={s.scroll}><table className={s.table+' '+s.plots}><thead><tr><H c="name">Behavior</H><H c="precision">{sample==='assisted'?'Agreed when AI said yes':'Right when it says yes'}</H><H c="recall">{sample==='assisted'?'AI found what you agreed on':'Found when it answered'}</H><H c="unknown" num>Couldn’t tell</H><H c="n" num>Answered yes / no</H><th className={s.num}>Found, all calls</th></tr></thead>
        <tbody>{rows.map(({key,t:x})=><tr key={key} data-on={drill?.key===key||undefined}><td><button className={s.name} onClick={()=>setDrill({key,show:'all'})}>{behavior(key).name}</button></td><td><Plot r={x.precision} bar={GATE.precision}/></td><td><Plot r={x.recall} bar={GATE.recall}/></td><td className={s.num}><button className={s.cell+((x.unknownRate.value??0)>GATE.unknown?' '+s.over20:'')} onClick={()=>setDrill({key,show:'unknown'})}>{pct(x.unknownRate.value)}</button></td><td className={s.num}>{x.judgedYes} / {x.judgedNo}</td><td className={s.num}><Num r={x.caught}/></td></tr>)}</tbody></table></div></section>
    <div className={s.two}><Bias obs={obs} v={v}/><Trend obs={obs}/></div>
    {drill&&<Drill about={drill.key} show={drill.show} obs={mine.filter(o=>o.key===drill.key)} v={v} sample={sample} set={setDrill}/>}
  </div>;
}
function Plot({r,bar}:{r:Rate;bar:number}){
  if(r.value==null)return <span className="muted">No examples</span>;
  const low=r.value<bar;
  return <span className={s.plot} title={`${pct(r.value)}, likely between ${range(r).replace('–','% and ')}%`}><span className={s.track}><i style={{left:r.lo*100+'%',width:(r.hi-r.lo)*100+'%'}} data-low={low||undefined}/><b style={{left:r.value*100+'%'}} data-low={low||undefined}/><u style={{left:bar*100+'%'}}/></span><span className={s.fig}>{pct(r.value)}<small>{range(r)}</small></span></span>;
}
function Bias({obs,v}:{obs:Obs[];v:Version}){
  const rows=FOCUS.map(key=>{const f=(x:Sample)=>score(obs.filter(o=>o.key===key&&inSample(o,x)),v).agreement.value;return {key,blind:f('holdout'),seen:f('assisted')}}),lo=.7,x=(n:number)=>Math.max(0,(n-lo)/(1-lo))*100;
  const gap=rows.filter(r=>r.blind!=null&&r.seen!=null).map(r=>r.seen!-r.blind!),avg=gap.length?gap.reduce((a,b)=>a+b,0)/gap.length:0;
  return <section className={s.block}><div className={s.head}><h2>Does seeing the AI’s answer sway you?</h2><p>{avg>.03?`You agree with the AI ${Math.round(avg*100)} points more often when you see its answer first. That’s why an assisted review never counts toward a standing.`:'Not noticeably so far.'}</p></div>
    <div className={s.legend}><span><i/>Judged blind</span><span><i data-seen/>Saw the AI first</span></div>
    <div className={s.dumb}>{rows.map(r=>r.blind==null||r.seen==null?null:<div key={r.key}><span>{behavior(r.key).name}</span><span className={s.track}><i style={{left:Math.min(x(r.blind),x(r.seen))+'%',width:Math.abs(x(r.seen)-x(r.blind))+'%'}}/><b style={{left:x(r.blind)+'%'}}/><b data-seen style={{left:x(r.seen)+'%'}}/></span><em>{pct(r.blind)} → {pct(r.seen)}</em></div>)}</div><p className={s.axis}><span>70% agreement</span><span>100%</span></p></section>;
}
/** Each behavior under each version, on the same calls. */
function Trend({obs}:{obs:Obs[]}){
  const o=official(obs);
  return <section className={s.block}><div className={s.head}><h2>Version by version</h2><p>Share of the official check the AI matched, with “couldn’t tell” counted as not matched.</p></div>
    <div className={s.slopes}>{FOCUS.map(key=>{const m=VERSIONS.map(v=>{const x=score(o.filter(y=>y.key===key),v.id);return (x.tp+x.tn)/Math.max(1,x.tp+x.tn+x.fp+x.fn+x.unknown)}),[a,b]=m,Y=(n:number)=>46-(n-.5)/.5*42,down=b<a-.02;
      return <figure key={key} data-down={down||undefined}><figcaption>{behavior(key).name}</figcaption><svg viewBox="0 0 120 50" role="img" aria-label={`${pct(a)} then ${pct(b)}`}><path d={`M6 46H114`}/><polyline points={`12,${Y(a)} 108,${Y(b)}`}/><circle cx="12" cy={Y(a)} r="3.5"/><circle cx="108" cy={Y(b)} r="3.5"/></svg><p><span>{pct(a)}</span><b>{pct(b)} {down?'↓':b>a+.02?'↑':'→'}</b></p></figure>})}</div></section>;
}
function Drill({about,show,obs,v,sample,set}:{about:Cue;show:Verdict|'all';obs:Obs[];v:Version;sample:Sample;set:(d:{key:Cue;show:Verdict|'all'}|null)=>void}){
  const b=behavior(about),t=score(obs,v),st=sample==='holdout'&&v===LATEST?standing(obs,about).status:readiness(t),seen=obs.map(o=>({o,v:verdict(o.mine,aiOf(o.call,o.key,v))}));
  const kinds=(['false','missed','evidence','unknown','correct','negative','excluded'] as Verdict[]).map(k=>[k,seen.filter(x=>x.v===k).length] as const);
  const first=kinds.find(([k,n])=>n&&k!=='correct'&&k!=='negative')?.[0]??'correct',on=show==='all'?first:show,list=seen.filter(x=>x.v===on),[open,setOpen]=useState<string|null>(null);
  const picked=list.find(x=>x.o.call.id===open)??list[0],have=t.yes+t.no,need=callsNeeded(t.judgedYes/Math.max(1,have),t.judgedNo/Math.max(1,have)),ref=useRef<HTMLElement>(null);
  useEffect(()=>{ref.current?.focus();const f=(e:KeyboardEvent)=>{if(e.key==='Escape')set(null)};window.addEventListener('keydown',f);return ()=>window.removeEventListener('keydown',f)},[about]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={s.drawbg} onMouseDown={e=>e.target===e.currentTarget&&set(null)}><section className={s.draw} ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={b.name}>
    <div className={s.dhead}><div><h2>{b.name}</h2>{st&&<Chip status={st}/>}</div><button className="iconbtn" onClick={()=>set(null)} aria-label="Close"><Icon d={I.x}/></button></div>
    <p className={s.def}>{b.definition}</p>{st&&<p className={s.def}><b>{STATUS[st].next}</b>{(st==='few'||st==='validating')&&Number.isFinite(need)&&need>have?` At this rate, a check of about ${need} people.`:''}</p>}
    <div className={s.box4}><table><thead><tr><th/><th>AI: happened</th><th>AI: didn’t</th><th>AI: couldn’t tell</th></tr></thead><tbody><tr><th>You: happened</th><td data-ok>{t.tp}</td><td data-bad>{t.fn}</td><td>{t.unknownYes}</td></tr><tr><th>You: didn’t</th><td data-bad>{t.fp}</td><td data-ok>{t.tn}</td><td>{t.unknown-t.unknownYes}</td></tr></tbody></table>
      <p>Counting “couldn’t tell” as a miss, it found {pct(t.caught.value)} of the {t.yes} real ones.</p></div>
    <div className={s.kinds} role="group" aria-label="Which calls">{kinds.filter(([,n])=>n).map(([k,n])=><button key={k} aria-pressed={on===k} onClick={()=>{setOpen(null);set({key:about,show:k})}}>{VERDICT[k].label} <b>{n}</b></button>)}</div>
    {picked?<div className={s.cases}><ul>{list.map(({o})=><li key={o.call.id}><button aria-current={picked.o.call.id===o.call.id?'true':undefined} onClick={()=>setOpen(o.call.id)}><b>{o.call.name}</b><small>{o.call.day}</small></button></li>)}</ul>
      <div className={s.case}><Compare mine={picked.o.mine} ai={aiOf(picked.o.call,about,v)} v={picked.v} locked/><Transcript c={picked.o.call} marks={i=>({you:picked.o.mine.turns.includes(i),ai:aiOf(picked.o.call,about,v).turns.includes(i)})}/></div></div>:<p className={s.none}>No calls like this.</p>}
  </section></div>;
}

/* ---------- Versions ---------- */
const CH:Record<Change,[string,string]>={improved:['Improved','good'],regressed:['Got worse','bad'],lost:['Stopped answering','warn'],unknown:['Wrong, now unknown','quiet'],same:['Unchanged','quiet']};
function Versions({obs}:{obs:Obs[]}){
  const o=useMemo(()=>official(obs),[obs]),all=counts(o),[key,setKey]=useState<Cue>('promise'),[kind,setKind]=useState<Change>('regressed');
  const rows=FOCUS.map(k=>{const c=counts(o.filter(x=>x.key===k));return {k,c,worse:worse(c)}}),max=Math.max(1,...rows.map(r=>Math.max(r.c.improved.length,r.c.regressed.length+r.c.lost.length+r.c.unknown.length)));
  const calls=new Set(o.map(x=>x.call.id)).size,[a,b]=VERSIONS,list=counts(o.filter(x=>x.key===key))[kind],[open,setOpen]=useState<string|null>(null),picked=list.find(x=>x.call.id===open)??list[0];
  return <div className={s.ver}>
    <div className={s.vs}><div><small>{a.day}</small><b>{a.name}</b><span>{a.note}</span></div><i aria-hidden>→</i><div><small>{b.day}</small><b>{b.name}</b><span>{b.note}</span></div>
      <dl>{(['improved','regressed','lost','unknown','same'] as Change[]).map(k=><div key={k}><dt>{CH[k][0]}</dt><dd data-tone={CH[k][1]}>{all[k].length}</dd></div>)}<div><dt>Cost per call</dt><dd>{(b.cost*100).toFixed(1)}¢<small> was {(a.cost*100).toFixed(1)}¢</small></dd></div></dl></div>
    <div className={s.vgrid}><div className={s.stack}><section className={s.block}><div className={s.head}><h2>What changed, by behavior</h2><p>The same {calls} calls from the official check, scored against your answers. Now that you’ve seen these results, they can’t be the official check of the next version.</p></div>
      <div className={s.legend}><span><i data-c="bad"/>Got worse</span><span><i data-c="warn"/>Was right, now can’t tell</span><span><i data-c="quiet"/>Was wrong, now can’t tell</span><span><i data-c="good"/>Improved</span></div>
      <div className={s.div}>{rows.map(({k,c,worse})=>{const B=({x}:{x:Change})=>c[x].length?<button data-c={CH[x][1]} aria-pressed={key===k&&kind===x} style={{width:c[x].length/max*100+'%'}} aria-label={`${behavior(k).name}: ${CH[x][0]} ${c[x].length}`} onClick={()=>{setKey(k);setKind(x);setOpen(null)}}>{c[x].length}</button>:null;
        return <div key={k}><span>{behavior(k).name}{worse&&<Chip status="regressed"/>}</span><span className={s.neg}><B x="unknown"/><B x="lost"/><B x="regressed"/></span><span className={s.posi}><B x="improved"/></span></div>})}</div>
      <p className="hint">“Regression detected” counts both the ones that got worse and the ones it stopped answering, and appears only when chance is an unlikely explanation (under 5%).</p></section>
      <section className={s.block+' '+s.rerun}><div><h2>Try a new version</h2><p>Would send the {calls} judged calls to the AI again, for about ${(calls*b.cost).toFixed(2)}. It needs your yes each time and stops at the limit you set. This is off in the prototype.</p></div><button className="btn" disabled>Ask for a paid run</button></section></div>
      <section className={s.block}><div className={s.head}><h2>{behavior(key).name}: {CH[kind][0].toLowerCase()}</h2><p>{plural(list.length,'call')}</p></div>
        {picked?<div className={s.cases}><ul>{list.map(x=><li key={x.call.id}><button aria-current={picked===x?'true':undefined} onClick={()=>setOpen(x.call.id)}><b>{x.call.name}</b><small>{x.call.day}</small></button></li>)}</ul>
          <div className={s.case}><div className={s.compare}><div data-who="you"><span>You</span><b>{ANSWER[picked.mine.answer]}</b></div>{VERSIONS.map(v=><div key={v.id} data-who="ai"><span>{v.name}</span><b>{aiWords(aiOf(picked.call,key,v.id))}</b></div>)}</div><Transcript c={picked.call} marks={i=>({you:picked.mine.turns.includes(i),ai:aiOf(picked.call,key).turns.includes(i)})}/></div></div>:<p className={s.none}>No calls changed this way.</p>}</section></div>
  </div>;
}
