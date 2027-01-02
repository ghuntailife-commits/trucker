'use client';
import {useEffect,useState} from 'react';
import {policyStatus,type PosPolicy} from '../../src/pos/policy';
import s from './posWorkspace.module.css';

export const sections=['Overview','Guide','Policies','Brief','AI','Household','Notes','Referrals'] as const;
type Section=typeof sections[number];
export function jump(section:Section){
  const target=document.getElementById('pos-'+section);
  if(!target)return;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
export function Navigation({close}:{close:()=>void}){
  const [active,setActive]=useState<Section>('Overview');
  useEffect(()=>{
    let frame=0;
    const update=()=>{
      const edge=(document.getElementById('pos-nav')?.getBoundingClientRect().bottom??100)+30;
      const near=sections.filter(x=>{const el=document.getElementById('pos-'+x);return el&&el.getBoundingClientRect().top<=edge});
      const focus=document.activeElement;
      const selected=sections.find(x=>focus?.id==='pos-'+x);
      if(selected && focus && focus.getBoundingClientRect().bottom>edge && focus.getBoundingClientRect().top<innerHeight){setActive(selected);return}
      const end=sections[sections.length-1];
      const last=document.getElementById('pos-'+end);
      setActive(last&&last.getBoundingClientRect().bottom<=innerHeight+5?end:near.at(-1)??'Overview');
    };
    const request=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
    request();window.addEventListener('focusin',request);window.addEventListener('scroll',request,true);window.addEventListener('resize',request);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('focusin',request);window.removeEventListener('scroll',request,true);window.removeEventListener('resize',request)};
  },[]);
  return <nav className={s.jump} aria-label="Household sections">{sections.map(x=>
    <button type="button" key={x} aria-current={x===active?'location':undefined} onClick={()=>{close();jump(x)}}>{x==='AI'?'AI brief':x==='Guide'?'Call guide':x}</button>)}</nav>;
}
export function reviewItems(policies:PosPolicy[]){
  return policies.flatMap(p=>{
    const state=policyStatus(p);
    const flags=[...new Set([/laps|pending|declin|withdraw|terminat|surrend/i.test(state)?state:'',
      !(p.beneficiary||'').trim()?'No beneficiary shown on file':'',(p.requirements||'').trim(),...(p.alerts||[])].filter(Boolean))];
    return flags.length?[{p,flags}]:[];
  });
}
// The status badge already shows the stage, even when the card is collapsed.
export function PolicyFlags({policy}:{policy:PosPolicy}){
  const status=policyStatus(policy);
  const flags=reviewItems([policy])[0]?.flags.filter(flag=>flag!==status);
  if(!flags?.length)return null;
  return <ul className={s.flags} aria-label={`Policy flags for #${policy.policyNumber}`}>
    {flags.map(flag=><li key={flag}>{flag===policy.requirements?.trim()&&<b>Requirement: </b>}{flag}</li>)}
  </ul>;
}
