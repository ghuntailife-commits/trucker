'use client';
// Today's one-line Production notice and the compact Home summary (T-030, private preview). Both read the same summary of
// the same queue. They only link to Production. Neither one is a task, and nothing is added to the call list.
import { ACTION_LABEL } from '../../src/production/deals';
import { targetFor, type ProductionFilter } from '../../src/production/desk';
import { dueText, money } from './productionParts';
import type { Production } from './productionState';
import s from './productionDesk.module.css';

const TONE = { overdue: s.nRed, today: s.nAmber, later: '', clear: s.nClear, unsure: s.nAmber };

export function ProductionNotice({ prod }: { prod: Production }) {
  const x = prod.summary, next = x.overdue || x.dueToday ? x.next : null;
  return <section className={`${s.notice} ${TONE[x.state]}`} aria-label="Production notice">
    <span className={s.nLabel}>Production</span>
    <span className={s.nText}><b>{x.title}</b>{x.detail && <span className={s.sub}>{x.detail}</span>}</span>
    {next && <button className={s.nNext} onClick={() => prod.open(targetFor(next), 'today')}><b>{next.deal.insured}</b><span>{ACTION_LABEL[next.action.kind]} {'\u00b7'} {dueText(next.action.dueAt, prod.today).toLowerCase()}</span></button>}
    <button className="btn sm" onClick={() => prod.open(x.target, 'today')}>Open Production</button>
  </section>;
}

export function ProductionCard({ prod }: { prod: Production }) {
  const x = prod.summary, m = prod.desk.months[0], go = (filter: ProductionFilter) => () => prod.open({ filter }, 'home');
  const cells: [string, string, ProductionFilter, string][] = [
    ['Overdue', String(x.overdue), x.target.filter, x.overdue ? s.redNum : ''], ['Due today', String(x.dueToday), x.target.filter, x.dueToday ? s.amberNum : ''], ['Open MODs', String(x.openMods), 'mods', ''],
    ['Waiting', String(x.waiting), 'waiting', ''], [m ? `ICM ${m.label}` : 'ICM', m ? money(m.net) : 'None', 'posted', '']];
  return <section className={`hcard ${s.home}`} aria-label="Production queue">
    <header><h2>Production queue</h2><span className={s.muted}>Private preview, made-up deals</span><button className="linkish" onClick={() => prod.open(x.target, 'home')}>Open</button></header>
    <div className={s.hcells}>{cells.map(([label, v, f, tone]) => <button key={label} className={tone} onClick={go(f)}><small>{label}</small><b>{v}</b></button>)}</div>
    <div className={s.hfoot}>{x.next ? <button className={s.nNext} onClick={() => prod.open(targetFor(x.next!), 'home')}><b>{x.next.deal.insured}</b><span>{x.next.action.next} {'\u00b7'} {dueText(x.next.action.dueAt, prod.today).toLowerCase()}</span></button> : <span>{x.title}</span>}
      {x.detail && <span className={s.sub}>{x.detail}</span>}</div>
  </section>;
}
