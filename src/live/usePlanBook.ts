'use client';
import {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import {db,LIVE} from './supabase';
import {emptyBook,indexRules,type Book} from '../pos/decisions';
async function request(body?:unknown):Promise<Book>{
  const token=(await db().auth.getSession()).data.session?.access_token;
  if(!token)throw Error('Sign in again to load plan decisions.');
  const r=await fetch('/api/pos/codes',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined});
  const j=await r.json();
  if(!r.ok||!Array.isArray(j.entries))throw Error(j.error||'Could not load plan decisions.');
  return j;
}
export function usePlanBook(){
  const [book,set]=useState(emptyBook),[error,fail]=useState(''),[ready,loaded]=useState(!LIVE);
  const seq=useRef(0);
  const apply=useCallback((v:Book)=>{set(b=>v.version>=b.version?v:b);fail('');loaded(true)},[]);
  const refresh=useCallback(async()=>{
    if(!LIVE)return;
    const token=++seq.current;
    try{const b=await request();if(token===seq.current)apply(b)}
    catch{if(token===seq.current)fail('Plan decisions unavailable. Coverage may be incomplete.')}
  },[apply]);
  useEffect(()=>{
    if(!LIVE)return;
    const active=()=>{if(!document.hidden)void refresh()};
    void refresh();window.addEventListener('focus',active);const timer=setInterval(active,60000);
    return ()=>{++seq.current;clearInterval(timer);window.removeEventListener('focus',active)};
  },[refresh]);
  const rules=useMemo(()=>indexRules(book),[book]);
  async function save(body:unknown){
    if(!LIVE)throw Error('Saving is available in Dispatch only.');
    ++seq.current;
    const result=await request(body);++seq.current;apply(result);
  }
  return {book,rules,ready,error,refresh,save};
}
