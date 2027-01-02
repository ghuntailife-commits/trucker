'use client';
import { useState } from 'react';
import { groups, isTemporary, type Group, type RequiredAction } from '../../src/productionPilot/actions';
import type { Row } from '../../src/productionPilot/view';
import c from './pilotActions.module.css';

export type ActionLinks = {
  onTask?: (row: Row) => void;
  onTrack?: () => void;
  onReports?: (month: string) => void;
};
type Props = ActionLinks & {
  rows: RequiredAction[]; disabled: boolean; open: (id: string) => void;
};
const filters = ['all', 'held', 'draft', 'loss', 'credit', 'impact'] as const;
const badge = { mod: 'MOD', draft: 'Draft issue', held: 'Held', loss: 'Loss review', credit: 'Credit check', impact: 'Impact check' };
const pageSize = 5;

function ActionLine({ action: a, links }: { action: RequiredAction; links: Props }) {
  const [expanded, setExpanded] = useState(false);
  const { onTask, onTrack, onReports, open, disabled } = links;
  const go = a.task && onTask ? () => onTask(a.task!) : a.month && onReports ? () => onReports(a.month!)
    : a.person ? () => open(a.person!) : null;
  const label = a.task ? 'Open MOD' : a.month ? 'View reports' : a.possible ? 'Review match' : 'Open sale';
  return <li className={c.item}>
    <div className={c.line}>
      <div className={c.flag}>
        <span className={c[a.group]}>{a.task?.item?.state === 'waiting' ? 'MOD · Waiting' : badge[a.group]}</span>
        <small className={a.rank < 2 ? c.urgent : ''}>{a.when}</small>
      </div>
      <div className={c.who}>
        <strong>{a.name}</strong>
        <small>{a.policy ? 'Policy ' + a.policy : a.source}{a.possible && ' · Possible match'}</small>
      </div>
      <div className={c.what}>
        <b>{a.title}</b>
        <span>{a.next}</span>
      </div>
      <div className={c.links}>
        {go && <button type="button" className="btn sm" onClick={go} disabled={disabled}>{label}</button>}
        <button type="button" className="linkish" aria-expanded={expanded} onClick={() => setExpanded(x => !x)}>
          {expanded ? 'Hide details' : 'View details'}
        </button>
      </div>
    </div>
    {expanded && <div className={c.more}>
      <b>{a.source}{a.source.endsWith('review') && ' · This session only'}</b>
      <ul>{a.evidence.map((line, i) => <li key={i}>{line}</li>)}</ul>
      {!go && onTrack && <button type="button" className="linkish" disabled={disabled} onClick={onTrack}>Track a follow-up</button>}
    </div>}
  </li>;
}

export function ReportChecks(props: Props) {
  const all = props.rows;
  const [group, pick] = useState<Group | 'all'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const q = search.toLowerCase().trim();
  const found = q ? all.filter(a => [a.name, a.policy, a.title, a.next, ...a.evidence].some(s => s?.toLowerCase().includes(q))) : all;
  const temporary = all.some(isTemporary);
  const rows = group === 'all' ? found : found.filter(r => r.group === group);
  const reset = () => { pick('all'); setSearch(''); setLimit(pageSize); };
  return <section className={'panel ' + c.section} aria-label="Report checks">
    <div className={c.top}>
      <div>
        <h2>Report checks <span>{all.length}</span></h2>
        <p>All months · {temporary ? 'Includes temporary report previews' : 'From saved records'}. Verify each change before updating a sale.</p>
      </div>
      <input type="search" value={search} placeholder="Find a name, policy or code" aria-label="Search report checks"
        onChange={e => { setSearch(e.target.value); setLimit(pageSize); }} />
    </div>
    <div className={c.filters} role="group" aria-label="Filter actions">
      {filters.map(g => <button key={g} type="button" aria-pressed={group === g} onClick={() => { pick(g); setLimit(pageSize); }}>
        {g === 'all' ? 'All' : groups[g]} <b>{g === 'all' ? found.length : found.filter(a => a.group === g).length}</b>
      </button>)}
    </div>
    {rows.length ? <ol className={c.list}>{rows.slice(0, limit).map(a => <ActionLine key={a.key} action={a} links={props} />)}</ol> :
      <p className={c.empty} role="status">{group !== 'all' || q ? <>No checks match this filter. <button className="linkish" onClick={reset}>Show all</button></>
        : 'No checks found in the available records. Check Impact for new MODs and review any missing ICM weeks.'}</p>}
    {rows.length > 0 && <footer className={c.foot}>
      <span aria-live="polite">{Math.min(rows.length, limit)} of {rows.length} {rows.length === 1 ? 'check' : 'checks'} · A credit check alone does not mean a loss.</span>
      {rows.length > limit && <button className="linkish" onClick={() => setLimit(n => n + pageSize)}>Show {Math.min(rows.length - limit, pageSize)} more</button>}
      {limit > pageSize && rows.length > pageSize && <button className="linkish" onClick={() => setLimit(pageSize)}>Show fewer</button>}
    </footer>}
  </section>;
}
