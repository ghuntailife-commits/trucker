'use client';
import { useState } from 'react';
import type { RequiredAction } from '../../src/productionPilot/actions';
import { dayText } from '../../src/productionPilot/basics';
import { KINDS, type Item, type Kind } from '../../src/productionPilot/doc';
import type { Pilot, Row } from '../../src/productionPilot/view';
import { workKind, type Work } from '../../src/productionPilot/worklist';
import s from './productionDesk.module.css';
import css from './productionQueue.module.css';

export type Bucket = 'open' | 'waiting' | 'done' | 'impact';
type TypeFilter = 'all' | 'note' | 'mod';
const types: [TypeFilter,string][] = [['all','All'],['note','Sales notes'],['mod','MODs']];
function action(w: Work, expanded: boolean) {
  if (w.preview) return expanded ? 'Hide details' : 'View details';
  if (w.safety) return 'Review step';
  if (w.kind === 'mod') return 'Open MOD';
  if (w.task?.kind === 'icm') return 'Open sale';
  return w.task?.kind === 'note' ? 'Open note' : 'Open item';
}
export function Worklist({ p, open, waiting, onTask, onClosed, track, reconcile, bucket, choose, reviews }:{
  p: Pilot; open: Work[]; waiting: Work[]; bucket: Bucket; choose: (b: Bucket) => void;
  onTask: (r: Row) => void; onClosed: (i: Item) => void; track: (kind: Kind) => void;
  reconcile: () => void; reviews: RequiredAction[];
}) {
  const [limit, setLimit] = useState(5), [show, setShow] = useState('');
  const [type,setType] = useState<TypeFilter>('all');
  const [query,setQuery] = useState(''), q = query.trim().toLowerCase();
  const matches = (w: Work) => type==='all' || type===w.kind;
  const allSaved = open.filter(w=>!w.preview), previews = open.filter(w=>w.preview);
  const saved = allSaved.filter(matches), impact = previews.filter(matches), pending = waiting.filter(matches);
  const done = p.done.filter(i=>type==='all' || type===workKind(i.kind));
  const selected = bucket==='impact' && !previews.length ? 'open' : bucket;
  const items = selected==='impact' ? impact : selected==='waiting' ? pending : saved;
  const found = items.filter(w => !q || [w.name,w.text,w.next,w.task?.policy?.number,w.task?.item?.ref,w.preview?.policy].some(x=>x?.toLowerCase().includes(q)));
  const closed = done.map(i=>({i, name:(i.insuredId && (p.people.get(i.insuredId)?.name ?? p.doc.labels[i.insuredId]?.name)) || i.who}))
    .filter(({i,name})=> !q || [name,i.ref,i.text,i.answer?.proof,i.policyId && p.doc.policies[i.policyId]?.number].some(x=>x?.toLowerCase().includes(q)));
  const size = selected === 'done' ? closed.length : found.length;
  const overdue = allSaved.filter(w=>w.task?.urgency==='overdue').length, today = allSaved.filter(w=>w.task?.urgency==='today').length;
  const reminders = allSaved.filter(w=>w.urgent).length - overdue - today;
  const tabs: [Bucket,string,number][] = [['open','Needs you',saved.length],['waiting','Waiting',pending.length],['done','Closed',done.length]];
  if(previews.length) tabs.push(['impact','Verify in Impact',impact.length]);
  const reset = () => { setLimit(5); setShow(''); setQuery(''); };
  const pick = (b: Bucket) => { choose(b); reset(); };
  const holds = reviews.filter(a=>a.group==='held').length, draft = reviews.filter(a=>a.group==='draft'||a.group==='loss').length;
  return <section className={'panel '+s.queue} aria-label="Action required">
    <div className={s.head}>
      <div><h2>Action required</h2>
        <div className={s.muted}>{overdue>0 && <><strong className={s.red}>{overdue} overdue</strong> · </>}
          {today>0 && <><strong className={s.amber}>{today} due today</strong> · </>}{reminders>0 && <>{reminders} check-back{reminders>1?'s':''} · </>}All months</div>
      </div>
      <button className="btn sm primary" onClick={()=>track(type==='mod' ? 'mod' : 'note')}>＋ {type==='mod'?'Add MOD':type==='note'?'Add sales note':'Add note or MOD'}</button>
    </div>
    <div className={css.types} role="group" aria-label="Worklist type">
      <span>Type</span>
      {types.map(([key,label])=><button key={key} aria-pressed={type===key} onClick={()=>{setType(key);reset();}}>{label}</button>)}
    </div>
    <div className={css.status} role="group" aria-label="Worklist status">
      <span>Status</span>
      {tabs.map(([key,name,n])=><button key={key} aria-pressed={key===selected} onClick={()=>pick(key)}>{name} <b>{n}</b></button>)}
    </div>
    {selected==='impact' && <div className={s.note}>Temporary flags may refer to tracked work. Verify the full policy in Impact before adding an item.</div>}
    {(items.length > 5 || selected==='done' || query) && <div className={s.find}><input type="search" value={query} placeholder="Search names, requirements or policies" aria-label="Search worklist"
      onChange={e=>{setQuery(e.target.value);setLimit(5);}} /></div>}
    {selected==='done' ? closed.slice(0,limit).map(({i,name})=>
      <button key={i.id} className={css.row} onClick={()=>onClosed(i)} disabled={!i.insuredId}>
        <span><b>{name}</b><small className={css[workKind(i.kind)]}>{KINDS[i.kind].label}</small></span>
        <span>{i.text}<small>{i.answer?.proof}</small></span><span className={css.when}>Closed<small>{dayText(i.answer!.day)}</small></span>
        {i.insuredId && <span className={css.action}>Open sale</span>}
      </button>) : found.slice(0,limit).map(w=><div key={w.key}>
        <button className={css.row} onClick={()=>w.task ? onTask(w.task) : setShow(show===w.key?'':w.key)}
          aria-expanded={w.preview ? show===w.key : undefined}>
          <span><b>{w.name}</b><small className={css[w.kind]}>{w.label}{w.preview ? ' · Impact' : w.waiting ? ' · Waiting' : ''}</small></span>
          <span>{w.safety ? <><strong className={s.red}>{w.next}</strong><small>{w.text}</small></> : <>{w.text}<small>{w.next}</small></>}</span>
          <span className={css.when+' '+(w.urgent ? w.day===p.today ? s.amber : s.red : '')}>
            {w.timing}{w.day && <small>{dayText(w.day)}</small>}
          </span>
          <span className={css.action}>{action(w,show===w.key)}</span>
        </button>
        {w.preview && show===w.key && <div className={s.evidence}>
          <b>Temporary Impact preview</b> · {w.preview.evidence.join(' · ')}
          <div><button className="linkish" onClick={()=>track(w.kind==='mod'?'mod':'note')}>Track after verifying in Impact</button></div>
        </div>}
      </div>)}
    {size===0 && <div className={s.empty}>{q?'No matching work.': selected==='open' ?
      impact.length ? <button className="linkish" onClick={()=>pick('impact')}>Verify {impact.length} possible {impact.length===1?'requirement':'requirements'} from Impact →</button> :
      'No open items here. Check Impact for new requirements.':
      selected==='waiting'?'No replies pending.':selected==='done'?'No closed requirements.':'No Impact flags in this view.'}</div>}
    {size>5 && <div className={s.more}><button className="linkish" onClick={()=>setLimit(limit<size?limit+10:5)}>
      {limit<size?'Show more · '+(size-limit)+' left':'Show fewer'}</button></div>}
    <button className={s.reconcile} onClick={reconcile}>
      <span>{holds>0 && <>{holds} held · </>}{draft>0 && <>{draft} draft or loss {draft===1?'check':'checks'} · </>}
        {p.checks.length>0 ? p.checks.length+' to confirm' : reviews.length+' report checks'}</span>
      <b>Reconcile <span aria-hidden>→</span></b>
    </button>
  </section>;
}
