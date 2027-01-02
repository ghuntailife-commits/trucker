'use client';
import { dayTextY, monthText, usd } from '../../src/productionPilot/basics';
import { KINDS, STAGES, TAGS } from '../../src/productionPilot/doc';
import { liveCredits } from '../../src/productionPilot/icm';
import { matchEvidence, reviewedPolicies, type IcmSnapshots } from '../../src/productionPilot/icmPreview';
import type { Pilot } from '../../src/productionPilot/view';
import s from './productionDesk.module.css';

// Display the work and the signed entries together without turning preview
// events into saved stages or adding them to the report.
export function SaleHistory({p,id,data,expand}:{p:Pilot; id:string; data:IcmSnapshots; expand:boolean}) {
  const sale=p.closes.find(c=>c.insureds.some(i=>i.id===id));
  if (!sale) return null;
  const track=p.doc.tracks[id];
  const history=[{date:sale.day,label:'Sold in Dispatch',detail:sale.from}];
  for(const st of STAGES) {
    const mark=track?.stages[st.id];
    if(mark)history.push({date:mark.day,label:st.label,detail:mark.note});
  }
  for(const tag of TAGS) {
    const mark=track?.tags[tag.id];
    if(mark)history.push({date:mark.day,label:tag.label,detail:'Manual mark'+(mark.note?' · '+mark.note:'')});
  }
  for(const i of Object.values(p.doc.items)) if(i.insuredId===id) {
    const label=[KINDS[i.kind].label,i.ref].filter(Boolean).join(' ');
    if(i.opened)history.push({date:i.opened,label:label+' opened',detail:i.text});
    if(i.reply)history.push({date:i.reply.day,label:label+' answered',detail:i.reply.what});
    if(i.answer)history.push({date:i.answer.day,label:label+' cleared',detail:i.answer.proof});
  }
  for(const c of liveCredits(p.doc)){
    const policy=c.policyId && p.doc.policies[c.policyId];
    if(policy && policy.insuredId===id)history.push({date:c.run,label:'ICM net '+usd(c.net,true),detail:monthText(c.month)+' · '+policy.number+' · Gross '+usd(c.gross,true)});
  }
  history.sort((a,b)=>a.date.localeCompare(b.date));
  const {trails}=reviewedPolicies(data);
  const reports=matchEvidence(p,trails.map(t=>({...t,events:t.visits.flatMap(v=>v.events)})))
    .filter(x=>x.match==='policy' && x.id===id);
  return <details className={s.history} open={expand}>
    <summary>Sale history · {history.length} saved events{reports.length>0 && ' + weekly reports'}</summary>
    <ol>{history.map((e,i)=><li key={i}><time dateTime={e.date}>{dayTextY(e.date)}</time>
      <div><b>{e.label}</b>{e.detail && <small>{e.detail}</small>}</div></li>)}</ol>
    {reports.length>0 && <div className={s.preview}>
      <b>Weekly reports · Evidence only</b>
      {reports.map(({row})=><div key={row.policy}>{row.visits.map(v=><div key={v.source+v.period}>
        <small>{v.period} · {v.source==='submit'?'Weekly Submit':'Advance Details'} · {row.policy}</small>
        {v.events.map((e,i)=><div key={i}>{[e.section,e.trailer].filter(Boolean).join(' · ')} · {'impact' in e ?
          usd(e.impact,true)+' production on '+dayTextY(e.run) : 'Submitted '+dayTextY(e.submitted)}</div>)}
      </div>)}</div>)}
    </div>}
  </details>;
}
