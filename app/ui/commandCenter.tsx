'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import styles from './commandCenter.module.css';

type Item = {label:string; detail:string; run:()=>void};
export function CommandCenter({items,find,select,blocked}:{
  items:Item[];find:(q:string)=>Contact[];select:(id:string)=>void;blocked:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');
  const [index,setIndex]=useState(0);
  const list=useId();
  function launch() {
    if(blocked || document.querySelector('.modal-bg,dialog[open],[role="dialog"]')) return;
    setQuery('');setIndex(0);dialog.current?.showModal();input.current?.focus();
  }
  useEffect(()=>{
    if(blocked) dialog.current?.close();
    const key=(e:KeyboardEvent)=>{
      if(e.isComposing || e.repeat || e.altKey || e.shiftKey || !(e.metaKey||e.ctrlKey) || e.key.toLowerCase()!=='k') return;
      if(blocked || (e.target as HTMLElement)?.isContentEditable) return;
      e.preventDefault();
      if(dialog.current?.open) dialog.current.close();
      else launch();
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  const q=query.trim();
  const terms=q.toLowerCase().split(/\s+/);
  const phone=q.replace(/\D/g,'');
  const contacts:Item[]=q.length>=2 ? find(q).filter(c=>{
    if(phone.length>=2 && /^[+() .0-9-]+$/.test(q))
      return [c.phone,c.backup].some(v=>v?.replace(/\D/g,'').includes(phone));
    const fields=[c.first,c.last,c.company,c.city,c.state,c.email,c.phone,c.backup].join(' ').toLowerCase();
    return terms.every(term=>fields.includes(term));
  }).slice(0,8).map(c=>({
    label:[c.first,c.last].filter(Boolean).join(' ')||'Contact',
    detail:[c.phone||c.backup,c.company,c.state].filter(Boolean).join(' · '),
    run:()=>select(c.id)
  })):[];
  const pages=items.filter(item=>item.label.toLowerCase().includes(q.toLowerCase()));
  const options=q ? [...pages,...contacts] : [...pages.filter(p=>p.detail==='Go to page'),...pages.filter(p=>p.detail!=='Go to page')];
  const active=Math.max(0,Math.min(index,options.length-1));
  function pick(i:number) {
    const item=options[i];
    if(!item || blocked) return;
    dialog.current?.close();
    item.run();
  }
  return <>
    <button type="button" className={styles.trigger} disabled={blocked} aria-label="Open command center"
      aria-keyshortcuts="Control+k Meta+k" title="Command center · Ctrl or ⌘ K" onClick={launch}>⌘/Ctrl K</button>
    <dialog className={styles.dialog} ref={dialog} aria-label="Command center" onClose={()=>setQuery('')}
      onKeyDown={e=>e.stopPropagation()}>
      <div className={styles.head}>
        <input ref={input} placeholder="Search pages or contacts…" aria-label="Search pages or contacts"
          role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={list}
          aria-activedescendant={options.length?list+'-'+active:undefined} value={query}
          onChange={e=>{setQuery(e.target.value);setIndex(0);}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing) return;
            if(e.key==='Enter'){ e.preventDefault(); if(!e.repeat) pick(active); }
            if(options.length && (e.key==='ArrowDown'||e.key==='ArrowUp')){
              e.preventDefault();
              const next=(active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
              setIndex(next);
              document.getElementById(list+'-'+next)?.scrollIntoView({block:'nearest'});
            }
          }}/>
        <button type="button" className="btn sm" onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      <div role="listbox" id={list} aria-label="Matches" className={styles.list}>
        {options.map((item,i)=><div key={i} id={list+'-'+i} role="option" aria-selected={active===i}
          onClick={()=>pick(i)} onPointerMove={e=>{if(e.pointerType==='mouse') setIndex(i);}}>
          <strong>{item.label}</strong><small>{item.detail}</small>
        </div>)}
      </div>
      {!options.length && <p role="status">No matches. Try a page, name or last four digits.</p>}
      <small>↑ ↓ Choose　 Enter Open　 Esc Close</small>
    </dialog>
  </>;
}
