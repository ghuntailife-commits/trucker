'use client';
import {useEffect,useState} from 'react';
import {impactDate,yearsSince,policyStatus,samePerson,type PosPolicy} from '../../src/pos/policy';
import s from './posWorkspace.module.css';

export const sections=['Overview','Brief','Policies','Household','Notes','Referrals','Service'] as const;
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
      const last=document.getElementById('pos-Service');
      setActive(last&&last.getBoundingClientRect().bottom<=innerHeight+5?'Service':near.at(-1)??'Overview');
    };
    const request=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
    request();window.addEventListener('focusin',request);window.addEventListener('scroll',request,true);window.addEventListener('resize',request);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('focusin',request);window.removeEventListener('scroll',request,true);window.removeEventListener('resize',request)};
  },[]);
  return <nav className={s.jump} aria-label="Household sections">{sections.map(x=>
    <button type="button" key={x} aria-current={x===active?'location':undefined} onClick={()=>{close();jump(x)}}>{x}</button>)}</nav>;
}
export function policiesFor(policies:PosPolicy[],name:string){
  return !name?policies:policies.filter(p=>samePerson(p.name||p.last+', '+p.first,name));
}
// Impact can store a declined application under the broad Lapsed stage.
// Use the same status as the policy detail and avoid aging the relationship from a decline.
export function policyHistory(policies:PosPolicy[],now:number){
  const declines:PosPolicy[]=[];
  let lapsed=0,since:number|null=null;
  for(const p of policies){
    const status=policyStatus(p);
    if(status==='Declined'){declines.push(p);continue}
    if(status==='Withdrawn'||status==='Pending')continue;
    if(status==='Lapsed')lapsed++;
    const date=impactDate(p.fields.IssueDate,now);
    if(date!=null&&(since==null||date<since))since=date;
  }
  return {declines,lapsed,since,oldestIssue:since,oldestYears:yearsSince(since,now)};
}
export function reviewItems(policies:PosPolicy[]){
  return policies.flatMap(p=>{
    const state=policyStatus(p);
    const flags=[...new Set([/laps|pending|declin|withdraw|terminat|surrend/i.test(state)?state:'',
      !(p.beneficiary||'').trim()?'No beneficiary shown on file':'',(p.requirements||'').trim(),...(p.alerts||[])].filter(Boolean))];
    return flags.length?[{p,flags}]:[];
  });
}
export function ServiceReview({policies,fix,open}:{policies:PosPolicy[];fix:number;open:(p:PosPolicy)=>void}){
  const concerns=reviewItems(policies);
  return <section id="pos-Service" tabIndex={-1} className={'panel '+s.service}>
    <div className="phead"><h3>Service review</h3><small className="muted">From the imported policies · Verify with the policyholder</small></div>
    {fix>0&&<button onClick={()=>jump('Household')}>Review {fix} phone {fix===1?'field':'fields'} in Household →</button>}
    {concerns.map(({p,flags})=><div key={p.policyNumber}>
      <button onClick={()=>open(p)}>{p.first} {p.last} · #{p.policyNumber} →</button>
      <ul>{flags.map(t=><li key={t}>{t}</li>)}</ul>
    </div>)}
    {!concerns.length&&!fix&&<p>No flags found in the imported fields.</p>}
    <button onClick={()=>jump('Notes')}>Record a service note →</button>
  </section>;
}
