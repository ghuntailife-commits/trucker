// Team: the leaderboard, each agent's numbers, the daily health check and the Monday coaching notes.
// George (admin) sees everyone and can open any agent's screen; the boss sees results and totals only.
'use client';
import { pAt } from '../../src/rules/results';
import { useSort } from './sort';
import { useEffect, useMemo, useState } from 'react';
import type { Team } from '../../src/app-store/useTeam';
import { loadAgentData } from '../../src/app-store/useTeam';
import type { Seed } from '../../src/app-store/agentSeeds';
import type { AgentId, AgentSetting } from '../../src/team/agents';
import { visibleAgents } from '../../src/team/agents';
import * as R from '../../src/reports/results';
import { healthCheck, healthCount, type Finding } from '../../src/team/health';
import { mondayNote, type CoachNote } from '../../src/team/coaching';
import { addDays, startOfDay, parts, md } from '../../src/rules/time';
import { TZ } from './shared';
import { Panel, Kpi, Legend, Columns, fmt$, fmtK, pctTxt, type Hue } from './charts';
import { useTips } from './results';
import { TodayNow, DailyHistory } from './teamDaily';
import { TeamTree } from './teamTree';
import { NumbersReport } from './numbers';
import { CostsReport } from './costs';

type RangeKind = 'today' | 'week' | 'lastweek' | 'month' | '30d';
const RANGES: [RangeKind, string][] = [['today', 'Today'], ['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['30d', 'Last 30 days']];
const HUES: Hue[] = ['a1', 'a2', 'a3', 'a4'];

/** Which group an agent belongs to on the Team page: the admin's or a lead's team, or the Greater agents with no lead. */
export function groupOf(a: AgentSetting): string { return a.role === 'admin' || a.role === 'lead' ? a.id : a.leadId ?? '_none'; }
export function groupName(key: string, team: AgentSetting[]): string {
  if (key === '_none') return 'Greater, no lead';
  return `${team.find(a => a.id === key)?.name ?? key}'s team`;
}
interface Series { key: string; name: string; hue: Hue; ids: Set<AgentId> }
/** At most four series in the charts (George, 2026-11-26: 21 agents): one per agent when four or fewer, else one per
 *  team, else the top three by ALP and everyone else. `ranked` is the agents in leaderboard order. */
export function seriesFor(ranked: AgentSetting[], team: AgentSetting[]): Series[] {
  if (ranked.length <= 4) return ranked.map((a, i) => ({ key: a.id, name: a.name, hue: HUES[i], ids: new Set([a.id]) }));
  const keys = [...new Set(ranked.map(groupOf))].sort((x, y) => (x === '_none' ? 1 : y === '_none' ? -1 : 0));
  if (keys.length >= 2 && keys.length <= 4) return keys.map((k, i) => ({ key: k, name: groupName(k, team), hue: HUES[i], ids: new Set(ranked.filter(a => groupOf(a) === k).map(a => a.id)) }));
  const top = ranked.slice(0, 3);
  return [...top.map((a, i) => ({ key: a.id, name: a.name, hue: HUES[i], ids: new Set([a.id]) })),
    { key: '_rest', name: 'Everyone else', hue: HUES[3], ids: new Set(ranked.slice(3).map(a => a.id)) }];
}
const wdIdx = (t: number) => (parts(t, TZ).wd + 6) % 7;
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const mdShort = f({ month: 'short', day: 'numeric' }), wdShort = f({ weekday: 'short' });

function rangeOf(k: RangeKind, now: number): R.Range {
  const today = startOfDay(now, TZ), mon = addDays(today, -wdIdx(now), TZ);
  if (k === 'today') return { from: today, to: addDays(today, 1, TZ), label: 'Today' };
  if (k === 'week') return { from: mon, to: addDays(today, 1, TZ), label: 'This week' };
  if (k === 'lastweek') return { from: addDays(mon, -7, TZ), to: mon, label: 'Last week' };
  return R.rangeFor(k === 'month' ? 'month' : '30d', now, TZ);
}

export interface BoardRow { a: AgentSetting; alp: number; sold: number; presented: number; scheduled: number; noShows: number; calledInto: number;
  dials: number; connects: number; monthAlp: number }
export function boardRow(a: AgentSetting, s: Seed, r: R.Range, now: number): BoardRow {
  const fu = R.funnel(s.log, s.sales, r), m = R.rangeFor('month', now, TZ);
  const sum = (from: number, to: number) => s.sales.filter(x => pAt(x) >= from && pAt(x) < to).reduce((t, x) => t + x.alp, 0);
  return { a, alp: sum(r.from, r.to), sold: fu.sold, presented: fu.presented, scheduled: fu.scheduled, noShows: fu.noShows,
    calledInto: fu.calledInto, dials: fu.dials, connects: fu.connects, monthAlp: sum(m.from, m.to) };
}
const showRate = (b: BoardRow) => { const shows = b.presented - b.calledInto; return shows + b.noShows ? shows / (shows + b.noShows) : 0; };

/** Inside Results (George, 2026-12-20): Results picks the people and loads their data; this draws the Team overview or daily history. */
export interface TeamEmbed { view: 'overview' | 'daily'; data: Partial<Record<AgentId, Seed>>; only: Set<AgentId> }

export function TeamPage({ t, now, live, onViewAs, onDial, embedded }: {
  t: Team; now: number; live?: { id: AgentId; data: Seed };
  onViewAs?: (id: AgentId) => void; onDial?: (id: string) => void; embedded?: TeamEmbed;
}) {
  const allVisible = visibleAgents({ id: t.viewer, role: t.role }, t.team);
  const [grp, setGrp] = useState<string>('all');
  const groups = [...new Set(allVisible.map(groupOf))];
  const agents = embedded ? allVisible.filter(a => embedded.only.has(a.id)) : grp === 'all' ? allVisible : allVisible.filter(a => groupOf(a) === grp);
  const [data0, setData] = useState<Partial<Record<AgentId, Seed>>>({});
  const data = embedded ? embedded.data : data0;
  const [rk, setRk] = useState<RangeKind>('month');
  const [sel, setSel] = useState<AgentId>(agents[0]?.id ?? 'george');
  const [view0, setView] = useState<'overview' | 'daily' | 'numbers' | 'costs'>('overview');
  const view = embedded ? embedded.view : view0;
  const boss = t.role === 'boss';
  useTips();

  useEffect(() => {
    if (embedded) return;
    let alive = true;
    Promise.all(agents.filter(a => a.id !== live?.id).map(async a => [a.id, await loadAgentData(a.id, now, TZ)] as const))
      .then(rows => { if (alive) setData(d => ({ ...d, ...Object.fromEntries(rows) })); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents.map(a => a.id).join(), live?.id]);
  const all: Partial<Record<AgentId, Seed>> = live ? { ...data, [live.id]: live.data } : data;
  const ready = agents.every(a => all[a.id]);
  const r = rangeOf(rk, now);

  const board = useMemo(() => (ready ? agents.map(a => boardRow(a, all[a.id]!, r, now)).sort((x, y) => y.alp - x.alp || y.presented - x.presented) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, rk, now, data, live?.data, t.team, grp, agents.map(a => a.id).join()]);
  const { sorted: boardS, th } = useSort(board, { alp: b => b.alp, name: b => b.a.name, sold: b => b.sold, presented: b => b.presented,
    close: b => b.presented ? b.sold / b.presented : null, booked: b => b.scheduled, show: b => b.presented - b.calledInto + b.noShows ? showRate(b) : null,
    dials: b => b.dials, reached: b => b.dials ? b.connects / b.dials : null, goal: b => b.a.goal ? b.monthAlp / b.a.goal : null });
  if (!ready) return embedded ? <div className="empty span4">Loading the team…</div> : <div className="respage"><div className="empty">Loading the team…</div></div>;
  if (!agents.length) return <div className="empty span4">Tick at least one person to see their numbers.</div>;

  const tot = board.reduce((acc, b) => ({ alp: acc.alp + b.alp, sold: acc.sold + b.sold, presented: acc.presented + b.presented,
    scheduled: acc.scheduled + b.scheduled, dials: acc.dials + b.dials, connects: acc.connects + b.connects }),
    { alp: 0, sold: 0, presented: 0, scheduled: 0, dials: 0, connects: 0 });
  const maxAlp = Math.max(1, ...board.map(b => b.alp));

  // the last 6 Mon–Sun weeks of ALP, and the last 14 days of dials, per agent
  const mon = addDays(startOfDay(now, TZ), -wdIdx(now), TZ);
  const weeks = Array.from({ length: 4 }, (_, i) => addDays(mon, -7 * (3 - i), TZ));
  const days = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(now, TZ), i - 13, TZ));
  const alpIn = (s: Seed, a: number, b: number) => s.sales.filter(x => pAt(x) >= a && pAt(x) < b).reduce((t2, x) => t2 + x.alp, 0);
  const dialsIn = (s: Seed, a: number, b: number) => s.log.filter(e => e.kind === 'Dial' && e.at >= a && e.at < b).reduce((t2, e) => t2 + e.count, 0);
  const series = seriesFor(board.map(b => b.a), t.team.agents);
  const hueOf = (id: AgentId) => series.find(x => x.ids.has(id))?.hue ?? 'muted';
  const sumOver = (x: Series, f: (s: Seed) => number) => [...x.ids].reduce((n, id) => n + f(all[id]!), 0);
  const weekCols = weeks.map(w => {
    const to = addDays(w, 7, TZ);
    return { label: mdShort.format(w), tip: `Week of ${mdShort.format(w)}: ${series.map(x => `${x.name} ${fmt$(sumOver(x, s => alpIn(s, w, to)))}`).join(' · ')}`,
      bars: series.map(x => ({ v: sumOver(x, s => alpIn(s, w, to)), hue: x.hue, tip: `${x.name}, week of ${mdShort.format(w)}: ${fmt$(sumOver(x, s => alpIn(s, w, to)))} ALP` })) };
  });
  const dayCols = days.map(dd => {
    const to = addDays(dd, 1, TZ);
    return { label: wdShort.format(dd).slice(0, 2), sub: String(parts(dd, TZ).d), on: dd === startOfDay(now, TZ),
      tip: `${md(dd, TZ)}: ${series.map(x => `${x.name} ${sumOver(x, s => dialsIn(s, dd, to))}`).join(' · ')} dials`,
      bars: series.map(x => ({ v: sumOver(x, s => dialsIn(s, dd, to)), hue: x.hue, tip: `${x.name}, ${md(dd, TZ)}: ${sumOver(x, s => dialsIn(s, dd, to))} dials` })) };
  });
  const legend = series.map(x => [x.hue, x.name] as [Hue, string]);
  const selA = agents.find(a => a.id === sel) ?? agents[0];
  // the viewer's own team: them and the people directly under them (George, 2026-11-27)
  const myTeam = allVisible.filter(a => groupOf(a) === t.viewer && all[a.id]);
  const myTeamName = t.role === 'admin' || t.role === 'lead' ? `${t.team.agents.find(a => a.id === t.viewer)?.name ?? 'My'}'s team` : 'My team';
  const teamNote = myTeam.length ? mondayNote({ name: 'team', now, tz: TZ, goal: myTeam.reduce((n, a) => n + (a.goal || 0), 0),
    log: myTeam.flatMap(a => all[a.id]!.log.map(e => ({ ...e, contactId: `${a.id}:${e.contactId}` }))),
    sales: myTeam.flatMap(a => all[a.id]!.sales), noSales: myTeam.flatMap(a => all[a.id]!.noSales) }) : null;

  return (
    <div className={embedded ? 'span4 teamembed' : 'respage teampage'}>
      {embedded && embedded.view === 'overview' && <div className="teambar"><div className="seg mini" role="group" aria-label="Date range">
        {RANGES.map(([k, l]) => <button key={k} className={rk === k ? 'on' : ''} onClick={() => setRk(k)}>{l}</button>)}</div></div>}
      {!embedded && <section className="hero">
        <div className="title">
          <div className="eyebrow">{boss ? 'Results and totals' : `${agents.length} agents${grp === 'all' ? '' : ` · ${groupName(grp, t.team.agents)}`}`}</div>
          <h1>Team</h1>
        </div>
        <div className="rtools">
          {groups.length > 1 && <label className="grpsel">Show <select value={grp} onChange={e => setGrp(e.target.value)} aria-label="Which team">
            <option value="all">Everyone ({allVisible.length})</option>
            {groups.map(g => <option key={g} value={g}>{groupName(g, t.team.agents)} ({allVisible.filter(a => groupOf(a) === g).length})</option>)}
          </select></label>}
          <div className="seg mini" role="group" aria-label="Team view">
            <button className={view === 'overview' ? 'on' : ''} onClick={() => setView('overview')}>Overview</button>
            <button className={view === 'daily' ? 'on' : ''} onClick={() => setView('daily')}>Daily history</button>
            {t.role === 'admin' && !boss && <button className={view === 'numbers' ? 'on' : ''} onClick={() => setView('numbers')}>Numbers</button>}
            {t.role === 'admin' && !boss && <button className={view === 'costs' ? 'on' : ''} onClick={() => setView('costs')}>Costs</button>}
          </div>
          {view === 'overview' && <div className="seg mini" role="group" aria-label="Date range">
            {RANGES.map(([k, l]) => <button key={k} className={rk === k ? 'on' : ''} onClick={() => setRk(k)}>{l}</button>)}
          </div>}
        </div>
      </section>}
      {view === 'numbers' ? <NumbersReport now={now} /> : view === 'costs' ? <CostsReport now={now} /> : view === 'daily' ? <div className="rgrid"><DailyHistory agents={agents} all={all} now={now} /></div> :
      <div className="rgrid">
        <div className="span4 kgrid k6" aria-label="Team totals">
            <Kpi label="Team ALP" value={fmt$(tot.alp)} tone="c-sold" sub={`${r.label} · ${mdShort.format(r.from)} – ${mdShort.format(r.to - 1)}`} />
            <Kpi label="Sales" value={tot.sold} />
            <Kpi label="Presented" value={tot.presented} sub={`close ${pctTxt(tot.sold, tot.presented)}`} />
            <Kpi label="Booked" value={tot.scheduled} />
            <Kpi label="Dials" value={tot.dials.toLocaleString('en-US')} />
            <Kpi label="Reached" value={pctTxt(tot.connects, tot.dials)} sub={`${tot.connects} people`} />
        </div>
        {/* the team tree with each person's month ALP, right under the totals it breaks down (George, 2026-12-21) */}
        <TeamTree t={t} agents={agents} all={all} now={now} />
        <TodayNow agents={agents} all={all} now={now} onPick={boss ? undefined : setSel} />

        <Panel span={4} title="Leaderboard" meta={boss ? "Ranked by ALP" : "Ranked by ALP · click an agent for their health check"}>
          <div className="tscroll board">
            <table className="rt lb">
              <thead><tr><th>#</th>{th('name', 'Agent')}{th('alp', 'ALP', 'alpc', -1)}{th('sold', 'Sales', 'num')}{th('presented', 'Presented', 'num')}{th('close', 'Close', 'num')}
                {th('booked', 'Booked', 'num')}{th('show', 'Show rate', 'num')}{th('dials', 'Dials', 'num')}{th('reached', 'Reached', 'num')}{th('goal', 'Month goal', 'goalc', -1)}</tr></thead>
              <tbody>
                {boardS.map((b, i) => {
                  const g = b.a.goal ? b.monthAlp / b.a.goal : 0;
                  return (
                    <tr key={b.a.id} className={`pick ${sel === b.a.id && !boss ? 'sel' : ''}`} tabIndex={0} onClick={() => setSel(b.a.id)}
                        onKeyDown={e => { if (e.key === 'Enter') setSel(b.a.id); }}>
                      <td className="muted">{i + 1}</td>
                      <td><span className="agentn"><i className={`sw ${hueOf(b.a.id)}`} /><b>{b.a.name}</b>{b.a.role === 'admin' && <small>admin</small>}{b.a.role === 'lead' && <small>lead</small>}{b.a.quo && <small className="quo">Quo</small>}</span></td>
                      <td className="alpc"><span className="inbar"><i className={hueOf(b.a.id)} style={{ width: `${100 * b.alp / maxAlp}%` }} /></span><b>{fmt$(b.alp)}</b></td>
                      <td className="num">{b.sold}</td><td className="num">{b.presented}</td><td className="num">{pctTxt(b.sold, b.presented)}</td>
                      <td className="num">{b.scheduled}</td><td className="num">{b.presented - b.calledInto + b.noShows ? Math.round(100 * showRate(b)) + '%' : '—'}</td>
                      <td className="num">{b.dials.toLocaleString('en-US')}</td><td className="num">{pctTxt(b.connects, b.dials)}</td>
                      <td className="goalc" data-tip={`${b.a.name}: ${fmt$(b.monthAlp)} of ${fmt$(b.a.goal)} this month`}>
                        <span className="meter sm"><i className="sold" style={{ width: Math.min(g, 1) * 100 + '%' }} /></span><small>{Math.round(g * 100)}% of {fmtK(b.a.goal)}</small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel span={2} title="ALP by week" meta={<Legend items={legend} />}>
          <Columns cols={weekCols} height={170} />
        </Panel>
        <Panel span={2} title="Dials by day" meta={<Legend items={legend} />} foot="Last 14 days, stacked by agent. Hover a bar for each agent's count.">
          <Columns cols={dayCols} height={170} stacked />
        </Panel>

        {!boss && selA && <AgentDetail key={selA.id} a={selA} s={all[selA.id]!} now={now} isLive={live?.id === selA.id}
          onViewAs={onViewAs} onDial={onDial} />}
        {!boss && myTeam.length > 0 && <Panel span={2} title={`Monday coaching note · ${myTeamName}`} meta={`${myTeam.length} ${myTeam.length === 1 ? 'person' : 'people'} · Mondays ${t.team.coachingHour} AM ET`}
          foot={<>The whole team&rsquo;s week together: {myTeam.map(a => a.name).join(', ')}. Each person&rsquo;s own note is in Coaching &gt; Numbers &gt; Monday notes.</>}>
          <CoachCard n={teamNote!} />
        </Panel>}
        {boss && <p className="hint span4 bossnote">You are seeing results and totals only. Contact names, numbers and notes stay with each agent.</p>}
      </div>}
    </div>
  );
}

function AgentDetail({ a, s, now, isLive, onViewAs, onDial }: { a: AgentSetting; s: Seed; now: number; isLive: boolean;
  onViewAs?: (id: AgentId) => void; onDial?: (id: string) => void }) {
  const findings = useMemo(() => healthCheck({ contacts: s.contacts, sales: s.sales, noSales: s.noSales, now, tz: TZ }), [s, now]);
  const byId = useMemo(() => new Map(s.contacts.map(c => [c.id, c])), [s.contacts]);
  const open = isLive ? onDial : undefined;
  return <>
    <Panel span={2} title={`Health check · ${a.name}`} meta={<HealthMeta f={findings} />}
      foot={isLive ? 'Runs every morning. Click a contact to open it in the dialer.' : <>Runs every morning. <button className="linkish" onClick={() => onViewAs?.(a.id)}>Open {a.name}&rsquo;s screen</button> to fix these.</>}>
      <HealthList findings={findings} name={id => { const c = byId.get(id); return c ? `${c.first} ${c.last}` : id; }} onOpen={open} />
    </Panel>
  </>;
}

function HealthMeta({ f }: { f: Finding[] }) {
  const n = healthCount(f);
  if (!f.length) return <span className="okline">All clear</span>;
  return <span>{n.fix ? <b className="c-noshow">{n.fix} to fix</b> : null}{n.fix && n.check ? ' · ' : ''}{n.check ? `${n.check} to look at` : ''}</span>;
}

const LEVEL: Record<Finding['level'], string> = { fix: 'Fix', check: 'Look', info: 'FYI' };
export function HealthList({ findings, name, onOpen, onAppt }: { findings: Finding[]; name: (id: string) => string; onOpen?: (id: string) => void; onAppt?: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(findings.find(f => f.level === 'fix')?.key ?? null);
  const [more, setMore] = useState(false);
  const toggle = (key: string, el: HTMLElement) => {
    setOpen(open === key ? null : key); setMore(false);
    // bring the opened list into view (it can open below the fold on a small screen)
    setTimeout(() => el.closest('.hf')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
  };
  if (!findings.length) return <p className="hint">Nothing to fix today. No passed appointments without a result, no late callbacks, no duplicate numbers.</p>;
  return (
    <div className="health">
      {findings.map(f => {
        const ids = more ? f.ids.slice(0, 200) : f.ids.slice(0, 12);
        return (
          <div className={`hf lv-${f.level} ${open === f.key ? 'on' : ''}`} key={f.key}>
            <button className="hfh" aria-expanded={open === f.key} onClick={e => toggle(f.key, e.currentTarget)}>
              <span className={`lvl lvl-${f.level}`}>{LEVEL[f.level]}</span><b>{f.title}</b>
              <span className="cnt">{f.ids.length.toLocaleString('en-US')}<i className="chev">{open === f.key ? '▴' : '▾'}</i></span>
            </button>
            {open === f.key && (
              <div className="hfb">
                <p className="hint">{f.detail}</p>
                <div className="hrows">
                  {ids.map(id => (
                    <div className="hrow" key={id}>
                      <span className="hn"><b>{name(id)}</b>{f.about?.[id] && <small>{f.about[id]}</small>}</span>
                      {/* a passed appointment opens on Appointments, where Sold / Presented / No-show live (George, 2026-12-01) */}
                      {f.key === 'pastAppt' && onAppt ? <button className="btn sm primary" onClick={() => onAppt(id)}>Open appointment</button>
                        : onOpen && <button className="btn sm" onClick={() => onOpen(id)}>Open in dialer</button>}
                    </div>
                  ))}
                </div>
                {f.ids.length > ids.length && <button className="linkish" onClick={() => setMore(true)}>Show {Math.min(f.ids.length, 200) - ids.length} more</button>}
                {!onOpen && <p className="hint">Open this agent&rsquo;s screen to work these.</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CoachCard({ n }: { n: CoachNote }) {
  const copy = () => { try { navigator.clipboard?.writeText(n.text); } catch { /* */ } };
  return (
    <div className="coach">
      <div className="mailhead"><span>Subject</span><b>{n.subject}</b></div>
      <p>{n.hello}</p>
      <p className="hint">Last week ({n.week.label}) next to the week before:</p>
      <div className="coachnums">{n.lines.map(l => <div className="cn" key={l.label}><span>{l.label}</span><b>{l.now}</b>
        <span className={`tr ${l.trend}`}>{l.trend === 'up' ? '▲' : l.trend === 'down' ? '▼' : '•'}</span><span className="muted">was {l.before}</span></div>)}</div>
      {n.wins.length > 0 && <><div className="eyebrow">What went well</div><ul>{n.wins.map(w => <li key={w}>{w}</li>)}</ul></>}
      <div className="focus">
        <div className="eyebrow">This week, one thing</div>
        <b>{n.focus.title}</b>
        <p>{n.focus.why}</p>
        <ul>{n.focus.how.map(h => <li key={h}>{h}</li>)}</ul>
      </div>
      {n.bestTime && <p>{n.bestTime}</p>}
      {n.pace && <p><b>{n.pace}</b></p>}
      <button className="linkish" onClick={copy}>Copy the note</button>
    </div>
  );
}
