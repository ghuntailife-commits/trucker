'use client';
import {useState} from 'react';
import {excludeOnly,categories,type DecisionKind} from '../../src/pos/decisions';
import type {usePlanBook} from '../../src/live/usePlanBook';
import {AilReference,CodeReviewNote} from './ailReference';
import s from './planReview.module.css';

type Props={registry:ReturnType<typeof usePlanBook>;impacts:[string,{policies:Set<string>;amount:number}][];close:()=>void};
const money=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
export function PlanReview({registry,impacts,close}:Props){
  const {rules,book,error,save,refresh}=registry;
  const [query,search]=useState(''),[saved,view]=useState(false),[notice,tell]=useState('');
  const [code,pick]=useState(''),[version,start]=useState(-1);
  const [kind,choose]=useState<DecisionKind|'reset'|''>(''),[meaning,describe]=useState(''),[source,cite]=useState('');
  const [busy,wait]=useState(false),[message,warn]=useState('');
  const impact=new Map(impacts),pending=[...impact.keys()].filter(k=>!rules.has(k));
  const options=(saved?[...rules.keys()].sort():pending).filter(k=>k.includes(query.trim().toUpperCase()));
  const old=rules.get(code),hit=impact.get(code),stale=version!==book.version;
  function open(k:string){
    const r=rules.get(k);
    pick(k);start(book.version);choose(r?.kind??'');describe(r?.meaning??'');cite(r?.source??'');warn('');tell('');
  }
  const reset=kind==='reset',next=!kind?'Choose a category':reset?'Pending review':categories[kind];
  async function confirm(){
    wait(true);
    try{
      await save({code,version,kind,meaning,source});
      open('');search('');tell(code+' · '+next+'. Coverage updated.');
    }catch(e){warn((e as Error).message);void refresh()}
    finally{wait(false)}
  }
  return <div className={s.review}>
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error} <button className="btn" onClick={refresh}>Retry</button></p>}
    {!code?<><div className={s.bar}>
      <button className={'btn '+(!saved?'primary':'')} onClick={()=>view(false)}>Pending ({pending.length})</button>
      <button className={'btn '+(saved?'primary':'')} onClick={()=>view(true)}>Agency decisions ({rules.size})</button>
      <input aria-label="Search codes" placeholder="Search codes" value={query} onChange={e=>search(e.target.value)}/>
    </div>
    <p className="hint">Amounts sum the printed lines on your in-force policies. Check the form for daily benefits and riders.</p>
    {!options.length&&<p>No matching codes.</p>}
    {options.map(k=>{
      const r=rules.get(k),x=impact.get(k);
      return <div className={s.item} key={k}>
        <div><AilReference code={k}/><small>{x?.policies.size??0} {x?.policies.size===1?'policy':'policies'}</small></div>
        {r?<div>{categories[r.kind]} · {r.meaning}<small>{r.source}</small></div>:<CodeReviewNote code={k}/>}
        <b>{money(x?.amount??0)}</b>
        <button className="btn" disabled={!!error} onClick={()=>open(k)}>{r?'Edit':'Review'}</button>
      </div>
    })}
    {book.history.length>0&&<details><summary>Recent changes</summary>{book.history.map((h,i)=><p key={i}>{new Date(h.at).toLocaleString()} · {h.by} · {h.code} · {h.previous?categories[h.previous.kind]:'Pending'} → {h.next?categories[h.next.kind]:'Pending'}</p>)}</details>}
    <div className={s.bar}><button className="btn" onClick={close}>Close</button></div></>:<>
    <div className={s.bar}><button disabled={busy} className="btn" onClick={()=>open('')}>← All codes</button><AilReference code={code}/></div>
    <CodeReviewNote code={code}/>
    <fieldset disabled={busy} className={s.fields}>
      <label>Count {code} as<select value={kind} onChange={e=>choose(e.target.value as typeof kind)}>
        <option value="">Choose a category</option>
        {Object.entries(categories).filter(([k])=>!excludeOnly(code)||k==="exclude").map(([k,v])=><option key={k} value={k}>{v}</option>)}
        {old&&<option value="reset">Remove decision and return to pending</option>}
      </select></label>
      {!reset&&<><label>Meaning for agents<input maxLength={180} value={meaning} onChange={e=>describe(e.target.value)} placeholder="Short plan description"/></label>
      <label>Verification source<input maxLength={140} value={source} onChange={e=>cite(e.target.value)} placeholder="Form, page or carrier confirmation"/></label></>}
    </fieldset>
    <div className={s.preview}><b>{old?categories[old.kind]:'Pending review'} → {next}</b>
      <p>Your list · {hit?.policies.size??0} in force · {money(hit?.amount??0)} in printed amounts</p>
      {kind&&<p>New contribution to life coverage · {money(kind==='wl'||kind==='term'?hit?.amount??0:0)}</p>}
      Applies to this exact code for all agents, including future imports. Keep client details out of shared notes.</div>
    {message&&<p role="alert">{message}</p>}
    {stale&&<p role="alert">Decisions changed. <button className="btn" onClick={()=>open(code)}>Reload decision</button></p>}
    <div className={s.bar}><button className="btn primary" disabled={busy||stale||!!error||!kind||(!reset&&(!meaning.trim()||!source.trim()))} onClick={confirm}>{busy?'Saving…':reset?'Remove for all agents':'Apply to all agents'}</button></div>
    </>}
  </div>
}
