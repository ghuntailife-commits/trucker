'use client';
// What Home and Today show for the Production pilot (T-030). Both read the queue's one summary and only link to it.
// Neither is a task, and nothing is added to the call list.
import { dayText, monthText, usd } from '../../src/productionPilot/basics';
import { workSummary, type Work } from '../../src/productionPilot/worklist';
import type { From, PilotDesk } from './pilotState';
import c from './pilot.module.css';

const Next = ({ desk, from, work }: { desk: PilotDesk; from: From; work: Work }) => {
  const r = work.task;
  return r ? <button className={c.next} onClick={() => desk.go({ filter: 'todo', person: r.insuredId, item: r.item?.id ?? null }, from)}>
    <b>{r.name}</b><span>{work.safety ? work.next : r.title} · {work.timing}</span></button> : null;
};
const summaryFor = (desk: PilotDesk) => desk.pilot && desk.summary ? workSummary(desk.pilot, desk.summary) : null;

/** A queue that didn't load must never look like an empty one. */
const Failed = ({ desk }: { desk: PilotDesk }) => (desk.state === 'failed' ? <><span className={c.nt}><b>Could not load your queue.</b><small>Something may be due.</small></span><button className="btn sm" onClick={() => void desk.refresh()}>Try again</button></> : null);
const Behind = ({ desk }: { desk: PilotDesk }) => (desk.note ? <small className={c.amber}>{desk.note}</small> : null);

export function PilotToday({ desk }: { desk: PilotDesk }) {
  const s = summaryFor(desk);
  if (!s) return desk.state === 'failed' ? <section className={`${c.notice} ${c.s_today}`} aria-label="Production"><b className={c.nl}>Production</b><Failed desk={desk} /></section> : null;
  return <section className={`${c.notice} ${c[`s_${s.tone}`]}`} aria-label="Production"><b className={c.nl}>Production</b><span className={c.nt}><b>{s.title}</b>{s.detail && <small>{s.detail}</small>}<Behind desk={desk} /></span>
    {s.first && (s.first.safety || s.first.urgent) && <Next work={s.first} desk={desk} from="today" />}<button className="btn sm" onClick={() => desk.go({ filter: s.filter }, 'today')}>Open Production</button></section>;
}

export function PilotHome({ desk }: { desk: PilotDesk }) {
  const s = summaryFor(desk);
  if (!s) return desk.state === 'failed' ? <section className={`hcard ${c.home}`} aria-label="Production queue"><header><h2>Production</h2></header><div className={c.failed}><Failed desk={desk} /></div></section> : null;
  const go = (filter: 'todo' | 'waiting' | 'checks') => () => desk.go({ filter }, 'home'), net = s.icm?.net;
  return <section className={`hcard ${c.home}`} aria-label="Production queue">
    <header><h2>Production</h2><span className={c.quiet}>Private to you</span><button className="linkish" onClick={go(s.filter as 'todo')}>Open</button></header>
    <div className={c.cells}>
      <button onClick={go('todo')} className={s.overdue ? c.red : ''}><small>Overdue</small><b>{s.overdue}</b></button>
      <button onClick={go('todo')} className={s.dueToday ? c.amb : ''}><small>Due today</small><b>{s.dueToday}</b></button>
      <button onClick={go('todo')}><small>Needs you</small><b>{s.open}</b></button>
      <button onClick={go('waiting')}><small>Waiting</small><b>{s.waiting}</b></button>
      <button onClick={go('checks')}><small>To confirm</small><b>{s.checks}</b></button>
      <button onClick={go('todo')}><small>{s.icm ? `ICM net, ${monthText(s.icm.month)}` : 'ICM net'}</small><b>{net ? usd(net.value) : 'Not entered'}</b>{net && <small>as of {dayText(net.asOf)}</small>}</button>
    </div>
    <div className={c.hf}>{s.first ? <Next work={s.first} desk={desk} from="home" /> : <span>{s.title}</span>}<Behind desk={desk} /></div>
  </section>;
}
