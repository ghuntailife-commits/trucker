'use client';
// Team tree on Results > Team overview (George, 2026-12-21): the leadership tree colored by rank (RGA blue, MGA green,
// GA orange, SA plum, AGT grey), each person's submitted ALP for the production month, and each leader's whole team.
// ‹ › steps back through past months to see how the team grew. Logic and tests: src/team/tree.ts.
import { useEffect, useMemo, useState } from 'react';
import type { Team } from '../../src/app-store/useTeam';
import type { Seed } from '../../src/app-store/agentSeeds';
import type { AgentId, AgentSetting, Rank } from '../../src/team/agents';
import { RANKS } from '../../src/team/agents';
import { buildTree, monthKey, sameShape, shapeOf, type TreeNode } from '../../src/team/tree';
import { pAt, saleAlp } from '../../src/rules/results';
import { prodMonth, productionWindow } from '../../src/rules/prodMonth';
import { addDays } from '../../src/rules/time';
import { PeriodNav } from './homeExec';
import { Panel, fmt$ } from './charts';
import { TZ } from './shared';

const md = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }).format(ms);

export function TeamTree({ t, agents, all, now }: { t: Team; agents: AgentSetting[]; all: Partial<Record<AgentId, Seed>>; now: number }) {
  const [selected, select] = useState<number | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const pm = productionWindow(now, selected, TZ);
  const live = prodMonth(now, TZ), prev = prodMonth(pm.prevStart, TZ);
  const history = t.team.treeHistory;
  const today = useMemo(() => shapeOf(t.team.agents), [t.team.agents]);
  // the admin's screen keeps this month's tree on record, so later months can look back at it
  const isAdmin = t.person ? t.person.role === 'admin' : t.role === 'admin';
  const liveKey = monthKey(live.y, live.m);
  useEffect(() => {
    if (!isAdmin || !t.ready || !Object.keys(today).length || sameShape(history?.[liveKey], today)) return;
    t.setTeamField({ treeHistory: { ...(history ?? {}), [liveKey]: today } });
  }, [isAdmin, t.ready, today, liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = monthKey(pm.y, pm.m), prevKey = monthKey(prev.y, prev.m);
  const recorded = pm.current ? today : history?.[key];
  const shape = recorded ?? today;
  const alpIn = (id: string, from: number, to: number) => {
    const s = all[id as AgentId];
    return s ? s.sales.filter(x => pAt(x) >= from && pAt(x) < to).reduce((n, x) => n + saleAlp(x), 0) : null;
  };
  const people = agents.filter(a => shape[a.id]).map(a => ({ id: a.id, name: a.name }));
  const roots = buildTree(people, shape, id => alpIn(id, pm.start, pm.next), id => alpIn(id, pm.prevStart, pm.start));
  const flat: TreeNode[] = []; const walk = (n: TreeNode) => { flat.push(n); n.children.forEach(walk); }; roots.forEach(walk);
  const max = Math.max(1, ...flat.map(n => n.own ?? 0));
  const total = roots.reduce((n, r) => n + r.team, 0);
  const prevTotal = flat.reduce((n, x) => n + (x.prev ?? 0), 0);
  // growth only when both months' trees are on record (or this month is live)
  const before = history?.[prevKey];
  const joined = before && recorded ? people.filter(p => !before[p.id]).length : null;

  const toggle = (id: string) => setClosed(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const row = (n: TreeNode): React.ReactNode => {
    const open = !closed.has(n.id), kids = n.children.length > 0;
    const diff = !pm.current && n.own != null && n.prev ? n.own - n.prev : null; // no arrow when last month had nothing to compare
    return <li key={n.id} className={`rk-${n.rank}`}>
      <div className="ttrow">
        {kids ? <button type="button" className="tttog" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${n.name}'s team`} onClick={() => toggle(n.id)}>{open ? '▾' : '▸'}</button> : <span className="tttog" />}
        <span className="ttrank" title={RANKS.find(r => r[0] === n.rank)?.[1]}><i />{n.rank}</span>
        <b className="ttname">{n.name}</b>
        <span className="ttbar" aria-hidden="true"><i style={{ width: n.own ? `${Math.max(2, (n.own / max) * 100)}%` : 0 }} /></span>
        <b className="ttalp">{n.own == null ? '—' : fmt$(n.own)}</b>
        <small className={`ttdiff ${diff == null || diff === 0 ? '' : diff > 0 ? 'up' : 'down'}`} title={`${prev.label}: ${n.prev == null ? '—' : fmt$(n.prev)}`}>
          {pm.current ? (n.prev ? `${prev.label.slice(0, 3)} ${fmt$(n.prev)}` : '') // the month is still going: last month for reference, not a drop
            : diff == null ? '' : diff === 0 ? `even vs ${prev.label.slice(0, 3)}` : `${diff > 0 ? '▲' : '▼'} ${fmt$(Math.abs(diff))}`}</small>
        {kids && <span className="ttteam">Team <b>{fmt$(n.team)}</b> · {n.people} {n.people === 1 ? 'person' : 'people'}</span>}
      </div>
      {kids && open && <ul>{n.children.map(row)}</ul>}
    </li>;
  };

  return <Panel span={4} className="ttree" title="Team tree" meta={<PeriodNav now={now} selected={selected} select={select} context="Team tree" />}
    foot={!recorded ? `Dispatch started keeping a monthly record of the tree in ${live.label} ${live.y}, so this month shows today's tree with ${pm.label}'s ALP.`
      : `Submitted ALP in the ${pm.label} production month, ${md(pm.start)} – ${md(addDays(pm.next, -1, TZ))}. Leaders show their own ALP and their whole team's.`}>
    <div className="tthead">
      <span><b>{fmt$(total)}</b> team ALP · {people.length} {people.length === 1 ? 'person' : 'people'}
        {joined != null && joined > 0 && <> · <b className="up">+{joined}</b> new since {prev.label}</>}
        <small> · {prev.label} {fmt$(prevTotal)}</small></span>
      <span className="ttlegend" aria-label="Ranks">{(['RGA', 'MGA', 'GA', 'SA', 'AGT'] as Rank[]).map(r => <span key={r} className={`rk-${r}`}><i />{r}</span>)}</span>
    </div>
    {roots.length ? <ul className="tt">{roots.map(row)}</ul> : <p className="hint">Nobody in the tree for this month.</p>}
  </Panel>;
}
