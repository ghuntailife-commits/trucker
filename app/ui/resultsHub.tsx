'use client';
// Results for me or for a team (George, 2026-12-20: "merge the team and results tab… a toggle for team and personal").
// Team mode keeps the Team overview and daily history, and runs every Results chart on the ticked people's numbers
// added up. Who you can tick follows the leadership tree: George sees everyone, a leader their whole tree.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Team } from '../../src/app-store/useTeam';
import { loadAgentData } from '../../src/app-store/useTeam';
import type { Seed } from '../../src/app-store/agentSeeds';
import { descendants, managerMayView, visibleAgents, type AgentId, type AgentSetting } from '../../src/team/agents';
import { ResultsPage, AgentOf, OpenAgent } from './results';
import { TeamPage } from './team';
import { TZ } from './shared';
import type { OnResult } from './appointments';
import type { Contact } from '../../src/rules/types';

type D = ReturnType<typeof useDialer>;
type Mode = 'me' | 'team';
/** `TAB_KEY` is the tab a person's own Results opens on. */
const MODE_KEY = 'dispatch-results-mode', TAB_KEY = 'trucker-results-tab', PEOPLE_KEY = 'dispatch-results-people';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage */ } };
const noop = () => {};

/** Which side Results shows. The saved Me / Team choice is only for your own screen. Someone else's screen (View as)
 *  opens on their own sales, where they can be edited, because Team totals are read-only (George, 2026-12-26). */
export function resultsMode(p: { agent: AgentId; self: AgentId; saved: Mode; choice: { agent: AgentId; mode: Mode } | null }): Mode {
  return p.choice?.agent === p.agent ? p.choice.mode : p.agent === p.self ? p.saved : 'me';
}

/** The dialer with every action turned off. The team book has other people's records in it, in its own order, so no action may
 *  reach the real one, whatever button is on the page (George, 2026-12-26). */
export const readOnly = (d: D): D => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'function' ? noop : v])) as unknown as D;

/** Everyone's records as one book: contact ids become "agent:id" so two agents' contacts never mix. */
export function mergeSeeds(d: D, picked: AgentSetting[], all: Partial<Record<AgentId, Seed>>): D {
  const contacts: Contact[] = [], log: D['log'] = [], sales: D['sales'] = [], noSales: D['noSales'] = [];
  for (const a of picked) {
    const s = all[a.id]; if (!s) continue;
    const k = (id: string) => `${a.id}:${id}`;
    for (const c of s.contacts) contacts.push({ ...c, id: k(c.id) });
    for (const e of s.log) log.push({ ...e, contactId: k(e.contactId) });
    for (const x of s.sales) sales.push({ ...x, contactId: k(x.contactId) });
    for (const x of s.noSales) noSales.push({ ...x, contactId: k(x.contactId) });
  }
  log.sort((x, y) => x.at - y.at); sales.sort((x, y) => x.at - y.at); noSales.sort((x, y) => x.at - y.at);
  return { ...readOnly(d), contacts, log, sales, noSales, byId: new Map(contacts.map(c => [c.id, c])),
    goal: picked.reduce((n, a) => n + (a.goal || 0), 0) };
}

export function ResultsHub({ homeReport, t, d, agent, self, onDial, onResult, onText, onMail, onViewAs, onOpenSales }: { homeReport?: { range?: { from: number; to: number; label: string } } | null; t: Team; d: D; agent: AgentId;
  /** whoever is signed in: `agent` is someone else while they use View as */ self: AgentId;
  onDial: (id: string) => void; onResult: OnResult; onText?: (id: string) => void; onMail?: Parameters<typeof ResultsPage>[0]['onMail']; onViewAs?: (id: AgentId) => void;
  /** switch to someone's screen and stay on Results */ onOpenSales?: (id: AgentId) => void }) {
  const visible = useMemo(() => visibleAgents({ id: t.viewer, role: t.role }, t.team), [t.viewer, t.role, t.team]);
  const canTeam = visible.length > 1;
  const [saved, setSaved] = useState<Mode>('me'), [choice, setChoice] = useState<{ agent: AgentId; mode: Mode } | null>(null);
  const mode = resultsMode({ agent, self, saved, choice });
  const [people, setPeople0] = useState<Set<AgentId> | null>(null);
  useEffect(() => { if (!homeReport && read(MODE_KEY) === 'team') setSaved('team');
    const p = read(PEOPLE_KEY); if (p) setPeople0(new Set(p.split(',').filter(Boolean))); }, []);
  const setMode = (m: Mode) => { setChoice({ agent, mode: m }); if (agent === self) { setSaved(m); write(MODE_KEY, m); } };
  /** From a sale in the team list to that person's own Sales tab, where it can be changed. */
  const openAgent = (id: AgentId) => { write(TAB_KEY, 'sales'); if (id === agent) setMode('me'); else onOpenSales?.(id); };
  const canOpen = (id: AgentId) => id === agent || (!!onOpenSales && (t.person?.role !== 'manager' || managerMayView(t.team, id)));
  const picked = useMemo(() => { const ok = people ? visible.filter(a => people.has(a.id)) : visible; return ok.length || !people ? ok : visible; }, [people, visible]);
  const setPeople = (ids: Set<AgentId>) => { setPeople0(ids); write(PEOPLE_KEY, [...ids].join(',')); };

  // everyone's numbers, loaded once when Team is first opened (this screen's own come straight from the dialer)
  const [data, setData] = useState<Partial<Record<AgentId, Seed>>>({});
  const team = canTeam && mode === 'team';
  useEffect(() => {
    if (!team) return;
    let alive = true;
    const need = visible.filter(a => a.id !== agent && !data[a.id]);
    Promise.all(need.map(async a => [a.id, await loadAgentData(a.id, d.now, TZ).catch(() => ({ contacts: [], log: [], sales: [], noSales: [] }) as Seed)] as const))
      .then(rows => { if (alive && rows.length) setData(x => ({ ...x, ...Object.fromEntries(rows) })); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, visible.map(a => a.id).join()]);
  const mine: Seed = useMemo(() => ({ contacts: d.contacts, log: d.log, sales: d.sales, noSales: d.noSales }), [d.contacts, d.log, d.sales, d.noSales]);
  const all = useMemo(() => ({ ...data, [agent]: mine }), [data, agent, mine]);
  const ready = picked.every(a => all[a.id]);
  const merged = useMemo(() => (team && ready ? mergeSeeds(d, picked, all) : d), [team, ready, d, picked, all]);
  const locked = useMemo(() => readOnly(d), [d]);
  const only = useMemo(() => new Set(picked.map(a => a.id)), [picked]);
  const nameOf = useMemo(() => { const m = new Map(t.team.agents.map(a => [a.id, a.name])); return (id: string) => m.get(id.split(':')[0]) ?? id.split(':')[0]; }, [t.team.agents]);

  const head = canTeam ? <>
    <div className="seg rmode" role="group" aria-label="Whose results">
      <button className={!team ? 'on' : ''} aria-pressed={!team} onClick={() => setMode('me')}>{agent === self ? 'Me' : nameOf(agent)}</button>
      <button className={team ? 'on' : ''} aria-pressed={team} onClick={() => setMode('team')}>Team</button>
    </div>
    {team && <PeoplePick visible={visible} all={t.team.agents} picked={only} onPick={setPeople} me={t.viewer as AgentId} />}
  </> : null;

  if (!team) return <ResultsPage evidenceAgent={!t.person || t.person.agent_id===agent || t.person.role==='admin' ? agent : undefined} homeReport={homeReport} d={d} onDial={onDial} onResult={onResult} onText={onText} onMail={onMail} head={head} />;
  if (!ready) return <ResultsPage d={locked} onDial={noop} onResult={noop as unknown as OnResult} head={head} title="Team results"
    team={{ overview: <div className="empty span4">Loading the team…</div>, daily: <div className="empty span4">Loading the team…</div> }} />;
  return <OpenAgent.Provider value={{ can: canOpen, open: openAgent }}><AgentOf.Provider value={nameOf}>
    <ResultsPage d={merged} onDial={noop} onResult={noop as unknown as OnResult} head={head} title={picked.length === visible.length ? 'Team results' : `Results · ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`}
      team={{ overview: <TeamPage t={t} now={d.now} onViewAs={onViewAs} embedded={{ view: 'overview', data: all, only }} />,
        daily: <TeamPage t={t} now={d.now} onViewAs={onViewAs} embedded={{ view: 'daily', data: all, only }} /> }} />
  </AgentOf.Provider></OpenAgent.Provider>;
}

/** Tick people on and off, or pick a whole team in one click (George, 2026-12-20). */
function PeoplePick({ visible, all, picked, onPick, me }: { visible: AgentSetting[]; all: AgentSetting[]; picked: Set<AgentId>; onPick: (ids: Set<AgentId>) => void; me: AgentId }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (!open) return; const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', off); return () => removeEventListener('pointerdown', off); }, [open]);
  const vis = new Set(visible.map(a => a.id));
  // every leader you can see, with their whole tree
  const teams = visible.map(a => ({ a, ids: [a.id, ...descendants(all, a.id).filter(x => vis.has(x.id)).map(x => x.id)] })).filter(x => x.ids.length > 1);
  const label = picked.size === visible.length ? `Everyone (${visible.length})` : teams.find(x => x.ids.length === picked.size && x.ids.every(id => picked.has(id)))
    ? `${teams.find(x => x.ids.length === picked.size && x.ids.every(id => picked.has(id)))!.a.name}'s team (${picked.size})` : `${picked.size} ${picked.size === 1 ? 'person' : 'people'}`;
  const toggle = (id: AgentId) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); if (n.size) onPick(n); };
  return <span className="ppick" ref={box}>
    <button className="mpbtn" aria-expanded={open} onClick={() => setOpen(o => !o)}>People: <b>{label}</b> ▾</button>
    {open && <div className="pplist" role="dialog" aria-label="Pick people">
      <div className="ppteams">
        <button className={picked.size === visible.length ? 'on' : ''} onClick={() => onPick(new Set(visible.map(a => a.id)))}>Everyone</button>
        {teams.map(x => <button key={x.a.id} onClick={() => onPick(new Set(x.ids))}>{x.a.id === me ? 'My team' : `${x.a.name.split(' ')[0]}'s team`} ({x.ids.length})</button>)}
        <button onClick={() => onPick(new Set([me].filter(id => vis.has(id))))}>Just me</button>
      </div>
      <div className="ppboxes">
        {visible.map(a => <label key={a.id} className="check"><input type="checkbox" checked={picked.has(a.id)} onChange={() => toggle(a.id)} /> {a.name}
          <small className="muted"> · {a.rank ?? 'AGT'}</small></label>)}
      </div>
      <p className="hint">Every chart on every tab adds up the people ticked here.</p>
    </div>}
  </span>;
}
