'use client';
import { useMemo, useState } from 'react';
import { dayText, monthText, usd } from '../../src/productionPilot/basics';
import { monthView } from '../../src/productionPilot/icm';
import { tally, creditState, pipelineLabels, type PipelineRow as Sale, type PipelineStage } from '../../src/productionPilot/pipeline';
import { submitted } from '../../src/productionPilot/sales';
import { policiesOf, type Pilot } from '../../src/productionPilot/view';
import { salesAttention, type RequiredAction } from '../../src/productionPilot/actions';
import { matchEvidence, reviewedPolicies, type IcmSnapshots } from '../../src/productionPilot/icmPreview';
import { netToGross, percent } from '../../src/productionPilot/ntg';
import { TZ } from './shared';
import reviewStyles from './productionBridge.module.css';
import s from './productionDesk.module.css';

const groups = [
  ['aws','Sold / AWS review'],['cleared','Notes cleared'],['sga','SGA approved'],['uploaded','In ICM'],['posted','ICM row matched'],
] as const;
type StageGroup = (typeof groups)[number][0];
export type StageFilter = StageGroup | 'all' | 'issues' | 'pending' | 'aligned' | 'different';
const stageOf = (r:Sale):StageGroup => r.stage==='sold'||r.stage==='sent'||r.stage==='submitted'?'aws':r.stage;
type Props = { p:Pilot; month:string; months:string[]; change:(month:string)=>void; sales:Sale[] };
type Jump = (filter:StageFilter)=>void;
const Month = ({month,months,change}:Pick<Props,'month'|'months'|'change'>)=>
  <select aria-label="Sales production month" value={month} onChange={e=>change(e.target.value)}>
    {months.map(m=><option key={m} value={m}>{monthText(m)}</option>)}
  </select>;

export function Progress({p,month,months,change,sales,jump,mtd,dates}:Props & {jump:Jump; mtd:()=>void; dates:string}) {
  const t=submitted(p.closes,month,TZ), v=monthView(p.doc,month), net=v.net, ntg=netToGross(v.reports[0]);
  const summary=groups.map(([id,name])=>{
    const selected=sales.filter(r=>stageOf(r)===id);
    return {id,name,n:selected.length,amount:tally(selected).original};
  });
  return <section className={'panel '+s.progress} aria-label="Production progress">
    <div className={s.head}><h2>Month to date</h2><Month month={month} months={months} change={change}/></div>
    <div className={s.numbers}>
      <button onClick={()=>jump('all')}><span>Submitted ALP</span><strong>{usd(t.original)}</strong><small>{t.closes} {t.closes===1?'close':'closes'} · {dates.replace(' to ','–')}</small></button>
      <button onClick={mtd}><span>ICM net ALP</span><strong>{net?usd(net.value):'—'}</strong><small>{net?'As of '+dayText(net.asOf):'No report for month'}{ntg!==null && ' · NTG '+percent(ntg)}</small></button>
    </div>
    <div className={s.barHead}><b>Latest recorded stage</b><span>ALP · {sales.length} insured</span></div>
    <div className={s.bar} aria-hidden>{summary.map(x=>x.n>0 && <i key={x.id} className={s[x.id]} style={{flex:x.n}}/>)}</div>
    <div className={s.legend}>{summary.map(x=>
      <button key={x.id} onClick={()=>jump(x.id)}><i className={s[x.id]}/>{x.name}<em>{usd(x.amount)}</em><b>{x.n}</b><span aria-hidden>›</span></button>)}</div>
    <div className={s.stageNote}>Each stage shows original ALP. A matched ICM row can include partial credit or a reversal.</div>
    <button className={s.reconcile} onClick={mtd}><span>Standard {usd(t.standard)} · Trial {usd(t.trial)}</span><b>MTD <span aria-hidden>→</span></b></button>
  </section>;
}

function Mark({r,stage}:{r:Sale;stage:PipelineStage}) {
  const date=r.dates[stage];
  if (stage==='cleared' && r.flags.includes('Sales note')) return (
    <span data-stage="note" className={reviewStyles.noteOpen} title={date?'Sales note open · Earlier clearance '+date:'Sales note open'}>
      <span className={s.phone}>Sales note</span>
      Open{date && <small>Prior {dayText(date)}</small>}
    </span>
  );
  return <span className={s.mark} title={pipelineLabels[stage]+(date?' · '+date:' · Date unrecorded')}>
    <span className={s.phone}>{pipelineLabels[stage]}</span>
    {date ? <><i aria-hidden>✓</i> {dayText(date)}</>: <span className={s.muted}>—</span>}
  </span>;
}

export function Tracker({p,month,months,change,sales,compact,filter,jump,open,checks,match,previews}:
  Props & {compact?:boolean; filter:StageFilter; jump:Jump; open:(id:string,item:string|null)=>void; checks:RequiredAction[]; match:()=>void; previews:IcmSnapshots}) {
  const [query,setQuery]=useState(''), [all,wide]=useState(false), [sort,order]=useState('recent');
  const q=query.trim().toLowerCase();
  // Never let a weekly result stand in for a saved row or infer its period.
  const previewed = useMemo(()=>{
    const {trails}=reviewedPolicies(previews);
    const matches=matchEvidence(p,trails.map(t=>({...t,events:t.visits.flatMap(v=>v.events)})));
    return new Set(matches.flatMap(row=>row.match==='policy' && row.id &&
      row.row.visits.some(v=>v.source==='advance') ? [row.id] : []));
  },[previews,p]);
  const attention=salesAttention(checks);
  const scoped=sales.filter(r=>all||r.month===month);
  const summary=tally(scoped,attention);
  const breakdown:[StageFilter,string,number][]=[['all','Submitted ALP',summary.original],['pending','No saved ICM row',summary.pending],
    ['different','Check amount or policy',summary.different],['aligned','Amounts agree',summary.aligned]];
  const filtered=sales.filter(r=>(all||r.month===month) &&
    (filter==='all' || (filter==='issues' ? r.review||attention.has(r.id||'') : creditState(r,attention)===filter || stageOf(r)===filter)) &&
    (!q || [r.name,r.insured.type,r.label,r.insured.from,...r.flags].some(v=>v?.toLowerCase().includes(q)) ||
      (!!r.id && policiesOf(p.doc,r.id).some(x=>[x.number,x.app].some(y=>y.toLowerCase().includes(q))))));
  filtered.sort((a,b)=>sort==='idle'?b.age-a.age:sort==='amount'?b.insured.original-a.insured.original:sort==='name'?a.name.localeCompare(b.name):b.insured.at-a.insured.at);
  const shown=compact?filtered.slice(0,5):filtered;
  return <section className={'panel '+s.tracker} aria-label="Sales tracker">
    <div className={s.head}>
      <div><h2>Sales tracker</h2><div className={s.muted}>{compact?monthText(month)+' · ':''}{filtered.length} insured · Dates reflect saved milestones</div></div>
      {compact ? <button className="linkish" onClick={()=>jump('all')}>View all sales →</button> :
        <div className={s.controls}>
          <input type="search" value={query} placeholder="Name or policy" aria-label="Search sales" onChange={e=>setQuery(e.target.value)} />
          <select aria-label="Filter by stage" value={filter} onChange={e=>jump(e.target.value as StageFilter)}>
            <option value="all">All stages</option>
            <option value="issues">Needs review</option><option value="pending">No saved ICM row</option><option value="different">Check amount or policy</option><option value="aligned">Amounts agree</option>
            {groups.map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select>
          <select aria-label="Order sales" value={sort} onChange={e=>order(e.target.value)}>
            <option value="recent">Newest sold</option><option value="idle">Longest idle</option>
            <option value="amount">Largest ALP</option><option value="name">Name A–Z</option>
          </select>
          <select aria-label="Tracker month" value={all?'all':month} onChange={e=>{wide(e.target.value==='all');if(e.target.value!=='all')change(e.target.value);}}>
            <option value="all">All months</option>{months.map(m=><option key={m} value={m}>{monthText(m)}</option>)}
          </select>
        </div>}
    </div>
    {!compact && <>
      <div className={s.split} role="group" aria-label="Submitted ALP by match status">
        {breakdown.map(([id,title,amount])=><button key={id} aria-pressed={filter===id && !q} onClick={()=>{setQuery('');jump(id);}}>
          {title}<strong>{usd(amount)}</strong>
        </button>)}
      </div>
      <div className={s.explain}>Original ALP for {all?'all months':monthText(month)} before search and filters. Check includes adjustments, other months and policy issues, even when amounts agree.
        {summary.excluded>0 && ' Unconfirmed amounts excluded · '+summary.excluded}</div>
    </>}
    <div className={s.columnHead}>
      <span>Insured / sold</span><span>ALP</span><span>AWS filed</span><span>Sales notes</span><span>SGA</span>
      <span>ICM upload</span><span>ICM net</span><span>Next step</span><span/>
    </div>
    {shown.map(r=>{
      const check=r.id && attention.get(r.id);
      const flags=[...r.flags];
      const onlyPreview = r.id && r.net===null && previewed.has(r.id);
      if (onlyPreview) flags.push('Weekly report');
      if(check) flags.push(!check.person?'Verify policy':check.group==='held'?'Hold queue':check.group==='draft'?'Draft check':'Loss check');
      const verified=!!r.id && !r.review && !check && creditState(r,attention)==='aligned';
      const next=verified?'Credit matches ALP':!r.action && check?
        (check.person?check.next:'Review policy '+check.policy+' in Report checks'):
        onlyPreview && !r.action?'Check report dates in sale history':r.next;
      const idle=r.age===0?'Updated today':r.age===1?'Updated yesterday':r.age+' days since update';
      return <button key={r.key} className={s.sale} onClick={()=>r.id?open(r.id,null):match()}>
        <span className={s.identity}><b>{r.name}</b><small>{dayText(r.day)} · {r.insured.spouse?'Spouse · ':''}{r.insured.type}{all?' · '+monthText(r.month):''}</small></span>
        <span className={s.amount}><span className={s.phone}>ALP </span>{r.submitted===null?'Held':usd(r.insured.original)}
          {r.submitted!==null && r.submitted!==r.insured.original && <small>Counts {usd(r.submitted)}</small>}</span>
        <span className={s.mobileStage}>{r.flags.includes('Sales note')
          ? 'Sales note open'+(r.noteOpened ? ' since '+dayText(r.noteOpened) : '')
          : r.label+(r.dates[r.stage] ? ' · '+dayText(r.dates[r.stage]!) : '')}</span>
        <Mark r={r} stage="submitted"/><Mark r={r} stage="cleared"/><Mark r={r} stage="sga"/><Mark r={r} stage="uploaded"/>
        <span className={s.net+' '+(verified?s.green:r.net!==null && r.net<0?s.red:'')}><span className={s.phone}>ICM net </span>
          {r.net!==null ? <>{usd(r.net)}<small>{r.dates.posted && dayText(r.dates.posted)}</small></> : <span className={s.muted}>—</span>}</span>
        <span className={s.result}>
          <b className={verified?s.green:flags.length?s.amber:''}>{flags.join(' · ') || (verified?'Matched':r.label)}</b>
          <small>{!verified && next+' · '}{idle}</small>
        </span>
        <span className={s.arrow} aria-hidden>›</span>
      </button>;
    })}
    {!filtered.length && <div className={s.empty}>No sales in this view. {!compact && <button className="linkish" onClick={()=>{setQuery('');wide(true);jump('all');}}>Show all months and stages</button>}</div>}
    <div className={s.note}>ICM net includes saved policy rows for the same ICM month. A dash means no matching record. Dates can be missing between confirmed stages.</div>
  </section>;
}
