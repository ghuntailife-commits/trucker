'use client';
import {categories,type Rules} from '../../src/pos/decisions';
export const PlanContext=createContext<Rules>(new Map());
function useDecision(code:string){return useContext(PlanContext).get(code.trim().toUpperCase())}
import {createContext,useContext,useEffect,useId,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import s from './ailReference.module.css';
type Lookup=typeof import('./ailLookup');
type Info=ReturnType<Lookup['describe']>;

function Definition({info,code,pick}:{info:Info;code:string;pick:(code:string)=>void}){
  const {entry:e,family,status,meaning,cite,normalized,select,trusted}=info;
  const rule=useDecision(code);
  const fields=e?[
    ['Form',e.forms.join(', ')],['Plan number',e.planCodes.join(', ')],
    ['Source heading',e.series===e.name?null:e.series],['Variant',Object.values(e.variant).filter(Boolean).join(' · ')],
    ['List comments',e.printedComments?.join(' · ')],['Limitations',e.limitations],['Also printed as',e.aliases.join(', ')]
  ].filter(([,value])=>value):[];
  return <article className={s.definition}>
    <div className={s.row}><h3>{code}</h3><span className={trusted?s.ok:s.warn}>{status}</span></div>
    {rule&&<p><b>Agency · {categories[rule.kind]}</b><br/>{rule.meaning}<br/>Source · {rule.source}</p>}
    <p className={s.meaning}>{meaning}</p>
    {normalized&&e&&<button type="button" className={s.related} onClick={()=>pick(e.code)}>Compare with {e.code} →</button>}
    {!normalized&&e&&<>
      {!!fields.length&&<dl>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {e.currentlySold!==null&&<p>Listed for new sales at publication · {e.currentlySold?'Yes':'No'}</p>}
      {[...e.conflicts,...e.notes].map((note,i)=><p key={i}>{note}</p>)}
    </>}
    {family&&<div className={s.chips}>{family.members.slice(0,8).map(m=><button type="button" key={m.key} onClick={()=>pick(m.code)}>{m.code}</button>)}</div>}
    {cite&&<div className={s.cite}><strong>Source</strong> {cite}</div>}
    {e&&e.sources.some(x=>x.text)&&<details><summary>View source wording</summary>
      {e.sources.map((x,i)=>x.text?<p key={i}>{x.page&&<b>p. {x.page} · </b>}{x.text}</p>:null)}
    </details>}
    <p className={s.fine}>{select?'Do not infer whole life coverage from the comment column. ':''}Reference only. Check the policy for current benefits and status.</p>
  </article>;
}

function Reference({db,initial,retry,close}:{db:Lookup|null|undefined;initial:string;retry:()=>void;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null),search=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState(''),[choice,setChoice]=useState(initial);
  const id=useId();
  const entries=useMemo(()=>db?.findEntries(query)??[],[db,query]);
  const extra=db?.extraCodes(query).filter(c=>!entries.some(e=>e.code===c))??[];
  const count=entries.length+extra.length;
  const pick=(code:string)=>{setChoice(code);setQuery('');dialog.current?.scrollTo(0,0);search.current?.focus({preventScroll:true})};
  useEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    search.current?.focus({preventScroll:true});
    return ()=>d.close();
  },[]);
  return createPortal(<dialog className={s.sheet} ref={dialog} aria-labelledby={id}
    onCancel={e=>{e.preventDefault();close()}} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close()}}}
    onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close()}}>
    <div className={s.inside}>
      <div className={s.row}><div><div className={s.kicker}>Spotter · Policy tools</div><h2 id={id}>AIL reference</h2></div>
        <button type="button" className={s.close} aria-label="Close reference" onClick={close}>×</button></div>
      <label className={s.search}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input ref={search} aria-label="Search AIL reference" placeholder="Search code, benefit, form or plan number" type="search" value={query}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&query.trim()&&db){
            e.preventDefault();
            const match=db.describe(query.trim());
            if(extra.includes(query.trim().toUpperCase())||match.entry||match.family||!entries.length)pick(query.trim());
            else pick(entries[0].code);
          }}}/></label>
      {initial&&!!(query||choice!==initial)&&<button className={s.related} type="button" onClick={()=>pick(initial)}>← Original code · {initial}</button>}
      {db===null?<p role="alert">Couldn’t load the reference. <button type="button" className={s.related} onClick={retry}>Try again</button></p>:
       !db?<p role="status">Loading AIL reference…</p>:query.trim()?<>
        <p role="status">{count?count+' matches shown':'No matches. Check the spelling or try a shorter term.'}</p>
         {db.describe(query.trim()).normalized&&<p>Possible spelling match. Check the code on the policy.</p>}
        <div className={s.results}>{extra.map(code=><button key={code} type="button" onClick={()=>pick(code)}><b>{code}</b><span>{db.describe(code).meaning}</span><small>{db.describe(code).status}</small></button>)}{entries.map(e=>{
          const info=db.describe(e.code);
          return <button key={e.key} type="button" onClick={()=>pick(e.code)}><b>{e.code}</b><span>{info.meaning}</span><small>{info.status}</small></button>
        })}</div>
       </>:choice?<Definition key={choice} info={db.describe(choice)} code={choice} pick={pick}/>:<>
        <p>Look up an abbreviation or search by the wording on the policy.</p>
        <div className={s.chips}>{['STRC10FN','LWLRMN','SRWLMS','ADB','WP'].map(c=><button key={c} type="button" onClick={()=>pick(c)}>{c}</button>)}</div>
       </>}
    </div>
  </dialog>,document.body);
}

export function CodeReviewNote({code}:{code:string}){
  const [db,setDb]=useState<Lookup|null>();
  useEffect(()=>{void import('./ailLookup').then(m=>setDb(m),()=>setDb(null))},[]);
  if(!db)return <div>{db===null?'Reference unavailable · check form':'Loading reference…'}</div>;
  const info=db.describe(code);
  return <div>{info.meaning}<small>{info.status}</small>
    {info.details&&<small>{info.details}</small>}{info.cite&&<small>{info.cite}</small>}</div>;
}

export function AilReference({code='',className}:{code?:string;className?:string}){
  const rule=useDecision(code);
  const [db,setDb]=useState<Lookup|null>(),[open,setOpen]=useState(false);
  const [anchor,setAnchor]=useState<DOMRect|null>(null);
  const trigger=useRef<HTMLButtonElement>(null),restoring=useRef(false),id=useId();
  const load=()=>{if(!db){setDb(undefined);void import('./ailLookup').then(m=>setDb(m),()=>setDb(null))}};
  const show=()=>{if(!code||open||restoring.current)return;load();setAnchor(trigger.current?.getBoundingClientRect()??null)};
  const hide=()=>setAnchor(null);
  useEffect(()=>{
    if(!anchor)return;
    window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);
    const dismiss=(e:KeyboardEvent)=>{if(e.key==='Escape')hide()};
    window.addEventListener('keydown',dismiss);
    return ()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide);window.removeEventListener('keydown',dismiss)};
  },[anchor]);
  const info=anchor&&db?.describe(code);
  return <>
    <button type="button" ref={trigger} className={className??s.code} aria-haspopup="dialog" aria-describedby={anchor?id:undefined}
      onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')hide()}}
      onClick={e=>{e.stopPropagation();hide();load();setOpen(true)}}>{code||'AIL reference'}</button>
    {anchor&&createPortal(<div className={s.tip} id={id} role="tooltip" style={{
      left:Math.max(10,Math.min(anchor.left,window.innerWidth-362)),
      ...(anchor.bottom<window.innerHeight/2?{top:anchor.bottom+6}:{bottom:window.innerHeight-anchor.top+6})}}>
      {rule?<><strong>{code} · {categories[rule.kind]}</strong><span>{rule.meaning}</span><small>Agency · {rule.source}</small></>:info?<><strong>{code} · {info.status}</strong><span>{info.meaning}</span>{info.details&&<small>{info.details}</small>}{info.cite&&<small>{info.cite}</small>}</>:db===null?'Reference unavailable':'Loading…'}
    </div>,document.body)}
    {open&&<Reference db={db} initial={code} retry={load} close={()=>{
      restoring.current=true;setOpen(false);requestAnimationFrame(()=>{trigger.current?.focus({preventScroll:true});restoring.current=false});
    }}/>}
  </>;
}
