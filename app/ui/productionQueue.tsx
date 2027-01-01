'use client';
import { useState } from 'react';
import type { RequiredAction } from '../../src/productionPilot/actions';
import { dayText } from '../../src/productionPilot/basics';
import { KINDS, type Item, type Kind } from '../../src/productionPilot/doc';
import type { Pilot, Row } from '../../src/productionPilot/view';
import type { Work } from '../../src/productionPilot/worklist';
import s from './productionDesk.module.css';

export type Bucket = 'open' | 'note' | 'mod' | 'waiting' | 'done' | 'impact';
export function Worklist({ p, open, waiting, onTask, onClosed, track, reconcile, bucket, choose, reviews }:{
  p: Pilot; open: Work[]; waiting: Work[]; bucket: Bucket; choose: (b: Bucket) => void;
  onTask: (r: Row) => void; onClosed: (i: Item) => void; track: (kind: Kind) => void;
  reconcile: () => void; reviews: RequiredAction[];
}) {
  const [limit, setLimit] = useState(5), [show, setShow] = useState('');
  const [query,setQuery] = useState(''), q = query.trim().toLowerCase();
  const saved=open.filter(x=>!x.preview), impact=open.filter(x=>x.preview);
  const tracked = new Set(saved.map(w=>w.key));
  const outstanding=[...saved,...waiting.filter(w=>!tracked.has(w.key))];
  const selected=bucket==='impact' && !impact.length?'open':bucket;
  const items = selected==='impact' ? impact : selected === 'waiting' ? waiting : selected === 'open' ? saved : outstanding.filter(w => w.kind === selected);
  const found = items.filter(w => !q || [w.name,w.text,w.next,w.task?.policy?.number,w.task?.item?.ref,w.preview?.policy].some(x=>x?.toLowerCase().includes(q)));
  const closed = p.done.map(i=>({i, name:(i.insuredId && (p.people.get(i.insuredId)?.name ?? p.doc.labels[i.insuredId]?.name)) || i.who}))
    .filter(({i,name})=> !q || [name,i.ref,i.text,i.answer?.proof,i.policyId && p.doc.policies[i.policyId]?.number].some(x=>x?.toLowerCase().includes(q)));
  const size = bucket === 'done' ? closed.length : found.length;
  const due = saved.filter(w=>w.task?.due && w.task.due<=p.today);
  const overdue=due.filter(w=>w.task?.due!==p.today).length, today=due.length-overdue;
  const reminders=saved.filter(w=>w.urgent && !due.includes(w)).length;
  const tabs: [Bucket,string,number][] = [['open','Needs you',saved.length],['note','Sales notes',outstanding.filter(w=>w.kind==='note').length],
    ['mod','MODs',outstanding.filter(w=>w.kind==='mod').length],['waiting','Waiting',waiting.length],['done','Closed',p.done.length]];
  if(impact.length)tabs.push(['impact','Verify in Impact',impact.length]);
  const pick = (b:Bucket) => { choose(b); setLimit(5); setShow(''); setQuery(''); };
  const holds = reviews.filter(a=>a.group==='held').length, draft = reviews.filter(a=>a.group==='draft'||a.group==='loss').length;
  return <section className={'panel '+s.queue} aria-label="Action required">
    <div className={s.head}>
      <div><h2>Action required</h2>
        <div className={s.muted}>{overdue>0 && <><strong className={s.red}>{overdue} overdue</strong> · </>}
          {today>0 && <><strong className={s.amber}>{today} due today</strong> · </>}{reminders>0 && <>{reminders} check-back{reminders>1?'s':''} · </>}All months</div>
      </div>
      <button className="btn sm primary" onClick={()=>track(bucket==='mod' ? 'mod' : 'note')}>＋ {bucket==='mod'?'Add MOD':bucket==='note'?'Add sales note':'Track item'}</button>
    </div>
    <div className={s.tabs} role="group" aria-label="Worklist filter">
      {tabs.map(([key,name,n])=><button key={key} aria-pressed={key===selected} onClick={()=>pick(key)}>{name} <b>{n}</b></button>)}
    </div>
    {selected==='impact' && <div className={s.note}>Temporary flags may refer to tracked work. Verify the full policy in Impact before adding an item.</div>}
    {(items.length > 5 || bucket==='done' || query) && <div className={s.find}><input type="search" value={query} placeholder="Search names, requirements or policies" aria-label="Search worklist"
      onChange={e=>{setQuery(e.target.value);setLimit(5);}} /></div>}
    {bucket==='done' ? closed.slice(0,limit).map(({i,name})=>
      <button key={i.id} className={s.task} onClick={()=>onClosed(i)} disabled={!i.insuredId}>
        <span><b>{name}</b><small>{KINDS[i.kind].label}</small></span>
        <span>{i.text}<small>{i.answer?.proof}</small></span><span className={s.when}>Closed<small>{dayText(i.answer!.day)}</small></span>
        <span className={s.arrow} aria-hidden>›</span>
      </button>) : found.slice(0,limit).map(w=><div key={w.key}>
        <button className={s.task} onClick={()=>w.task ? onTask(w.task) : setShow(show===w.key?'':w.key)}
          aria-expanded={w.preview ? show===w.key : undefined}>
          <span><b>{w.name}</b><small className={s[w.kind]}>{w.label}{w.preview ? ' · Impact' : w.waiting ? ' · Waiting' : ''}</small></span>
          <span className={s.need}>{w.text}<small>{w.next}</small></span>
          <span className={s.when+' '+(w.urgent ? w.day===p.today ? s.amber : s.red : '')}>
            {w.timing}{w.day && <small>{dayText(w.day)}</small>}
          </span>
          <span className={s.arrow} aria-hidden>{show===w.key?'⌄':'›'}</span>
        </button>
        {w.preview && show===w.key && <div className={s.evidence}>
          <b>Temporary Impact preview</b> · {w.preview.evidence.join(' · ')}
          <div><button className="linkish" onClick={()=>track(w.kind==='mod'?'mod':'note')}>Track after verifying in Impact</button></div>
        </div>}
      </div>)}
    {size===0 && <div className={s.empty}>{q?'No matching work.': selected==='open' ?
      impact.length ? <button className="linkish" onClick={()=>pick('impact')}>Verify {impact.length} possible {impact.length===1?'requirement':'requirements'} from Impact →</button> :
      'No open items here. Check Impact for new requirements.':
      bucket==='waiting'?'No replies pending.':bucket==='done'?'No closed requirements.':'No open items in this view.'}</div>}
    {size>5 && <div className={s.more}><button className="linkish" onClick={()=>setLimit(limit<size?limit+10:5)}>
      {limit<size?'Show more · '+(size-limit)+' left':'Show fewer'}</button></div>}
    <button className={s.reconcile} onClick={reconcile}>
      <span>{holds>0 && <>{holds} held · </>}{draft>0 && <>{draft} draft or loss {draft===1?'check':'checks'} · </>}
        {p.checks.length>0 ? p.checks.length+' to confirm' : reviews.length+' report checks'}</span>
      <b>Reconcile <span aria-hidden>→</span></b>
    </button>
  </section>;
}
