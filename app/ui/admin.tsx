'use client';
// Admin (George, 2026-12-20: "an entirely new page on the sidebar for only me that has ALL things administrative"):
// people and their switches, calling and texting, the leadership tree, numbers, costs, dialing rules and system status.
import { Fragment, useEffect, useState } from 'react';
import type { Team } from '../../src/app-store/useTeam';
import { byName } from '../../src/app-store/useTeam';
import { RANKS, descendants, makesLoop, type AgentId, type AgentSetting, type Rank } from '../../src/team/agents';
import { SettingsPage } from './settings';
import { StatusPage } from './status';
import { NumbersReport } from './numbers';
import { CostsReport } from './costs';
import { Panel } from './charts';
import type { Library } from '../../src/app-store/useLibrary';
import { planTransfer } from '../../src/library/transfer';
import { tagKind } from '../../src/rules/tags';
import { db, LIVE } from '../../src/live/supabase';
import { Dialog, TZ } from './shared';

export type AdminTab = 'people' | 'phone' | 'tree' | 'numbers' | 'costs' | 'rules' | 'status';
const TABS: [AdminTab, string][] = [['people', 'People'], ['phone', 'Calling & texting'], ['tree', 'Leadership tree'], ['numbers', 'Numbers'],
  ['costs', 'Costs'], ['rules', 'Dialing rules'], ['status', 'System status']];
const KEY = 'dispatch-admin-tab';

export function AdminPage({ t, now, start, lib, say }: { t: Team; now: number; start?: AdminTab | null; lib?: Library; say?: (m: string) => void }) {
  const [tab, setTab0] = useState<AdminTab>('people');
  useEffect(() => { if (start) { setTab0(start); return; } try { const v = localStorage.getItem(KEY) as AdminTab | null; if (v && TABS.some(x => x[0] === v)) setTab0(v); } catch { /* */ } }, [start]);
  const setTab = (v: AdminTab) => { setTab0(v); try { localStorage.setItem(KEY, v); } catch { /* */ } };
  return (
    <div className="respage adminpage">
      <section className="hero">
        <div className="title"><div className="eyebrow">Only you see this</div><h1>Admin</h1></div>
      </section>
      <nav className="subtabs" aria-label="Admin sections">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {tab === 'people' && <><SettingsPage t={t} only="team" /><div className="rgrid"><RemovePeople t={t} lib={lib} now={now} say={say} /></div></>}
      {tab === 'phone' && <SettingsPage t={t} only="phone" />}
      {tab === 'rules' && <SettingsPage t={t} only="rules" />}
      {tab === 'tree' && <div className="rgrid"><TreeEditor t={t} /></div>}
      {tab === 'numbers' && <div className="rgrid"><NumbersReport now={now} /></div>}
      {tab === 'costs' && <div className="rgrid"><CostsReport now={now} /></div>}
      {tab === 'status' && <StatusPage t={t} embedded />}
    </div>
  );
}

const RANK_ORDER: Record<string, number> = { RGA: -1, MGA: 0, GA: 1, SA: 2, AGT: 3 };
const order = (xs: AgentSetting[]) => byName(xs).sort((a, b) => (RANK_ORDER[a.rank ?? 'AGT'] ?? 3) - (RANK_ORDER[b.rank ?? 'AGT'] ?? 3));

/** The leadership tree: drag a person onto someone to put them under that person (George, 2026-12-20). Leaders see
 *  their whole tree in Results and their team's Monday note. Saves as soon as you drop. */
function TreeEditor({ t }: { t: Team }) {
  const agents = t.team.agents;
  const active = agents.filter(a => a.active);
  const [drag, setDrag] = useState<AgentId | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const known = new Set(active.map(a => a.id));
  const roots = order(active.filter(a => !a.leadId || !known.has(a.leadId))).sort((x, y) => (x.role === 'admin' ? 0 : 1) - (y.role === 'admin' ? 0 : 1));
  const kids = (id: AgentId) => order(active.filter(a => a.leadId === id));
  const name = (id: AgentId | null | undefined) => agents.find(a => a.id === id)?.name ?? 'nobody';

  const move = (id: AgentId, lead: AgentId | null) => {
    const a = agents.find(x => x.id === id); if (!a || a.leadId === lead || (lead == null && !a.leadId)) return;
    if (a.role === 'admin' && lead) { setMsg('The admin stays at the top.'); return; }
    if (lead && makesLoop(agents, id, lead)) { setMsg(`${name(lead)} is already under ${a.name}, so ${a.name} can't go under them.`); return; }
    t.setAgent(id, { leadId: lead });
    // a person with someone under them leads a team: they see it in Results
    const l = lead ? agents.find(x => x.id === lead) : null;
    if (l && l.role === 'agent') t.setAgent(l.id, { role: 'lead' });
    setMsg(lead ? `${a.name} is now under ${name(lead)}.` : `${a.name} is now at the top level.`);
  };
  const dropProps = (target: AgentId | null) => ({
    onDragOver: (e: React.DragEvent) => { if (drag && drag !== target) { e.preventDefault(); setOver(target ?? '_top'); } },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); if (drag) move(drag, target); setDrag(null); },
  });

  const Node = ({ a, depth }: { a: AgentSetting; depth: number }): React.ReactElement => {
    const under = kids(a.id), all = descendants(active, a.id).length;
    return <li>
      <div className={`tnode${over === a.id ? ' over' : ''}${drag === a.id ? ' lifted' : ''}`} draggable={a.role !== 'admin'}
        onDragStart={e => { setDrag(a.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
        {...dropProps(a.id)}>
        {a.role !== 'admin' && <span className="tgrip" aria-hidden>⋮⋮</span>}
        <b className="tname">{a.name}</b>
        <input className="tcode" placeholder="Code" defaultValue={a.code ?? ''} aria-label={`${a.name} agent code`} maxLength={12}
          onBlur={e => { const v = e.target.value.trim().toUpperCase(); if (v !== (a.code ?? '')) t.setAgent(a.id, { code: v || undefined }); }} />
        {/* everyone is an AGT unless set otherwise (George, 2026-12-20) */}
        <select value={a.rank ?? 'AGT'} aria-label={`${a.name} rank`} onChange={e => t.setAgent(a.id, { rank: e.target.value as Rank })}>
          {RANKS.map(([k, l]) => <option key={k} value={k}>{k} · {l}</option>)}
        </select>
        <span className="tsp" />
        {all > 0 && <small className="tunder">{all} under</small>}
        {depth > 0 && <button className="linkish small" onClick={() => move(a.id, null)} title="Take them out from under their leader">Move to top</button>}
      </div>
      {under.length > 0 && <ul>{under.map(k => <Node key={k.id} a={k} depth={depth + 1} />)}</ul>}
    </li>;
  };

  const off = byName(agents.filter(a => !a.active));
  return <Panel span={4} title="Leadership tree" meta={msg ? <span className="okline">{msg}</span> : 'Drag a person onto someone to put them under them'}
    foot="A leader sees everyone in their tree on Results (Team), and their team's Monday note. Changes save right away.">
    <ul className="ltree">{roots.map(a => <Node key={a.id} a={a} depth={0} />)}</ul>
    <div className={`ttop${over === '_top' ? ' over' : ''}`} {...dropProps(null)}>Drop here to put someone at the top level (under nobody)</div>
    {off.length > 0 && <p className="hint">Not active: {off.map((a, i) => <Fragment key={a.id}>{i ? ', ' : ''}{a.name}</Fragment>)}</p>}
  </Panel>;
}

async function patchAgent(id: string, action: 'remove' | 'restore'): Promise<{ agent?: AgentSetting; error?: string }> {
  if (!LIVE) return { error: 'Not in the demo.' };
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/admin/agent', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify({ id, action }) });
  return r.json().catch(() => ({ error: `Failed (${r.status})` }));
}

/** Remove someone from Dispatch (George, 2026-12-20): they can't sign in and drop off every list, but every contact,
 *  call, note and sale stays. Their contacts go back to the library's Aged tab, to another agent, or stay put. */
function RemovePeople({ t, lib, now, say }: { t: Team; lib?: Library; now: number; say?: (m: string) => void }) {
  const [who, setWho] = useState<AgentSetting | null>(null);
  const [busy, setBusy] = useState('');
  const gone = byName(t.team.agents.filter(a => a.removedAt));
  const can = byName(t.team.agents.filter(a => a.active && a.role !== 'admin'));
  const restore = async (a: AgentSetting) => {
    setBusy(a.id);
    const r = await patchAgent(a.id, 'restore');
    setBusy('');
    if (r.error || !r.agent) { say?.(r.error ?? 'Could not bring them back.'); return; }
    t.setAgent(a.id, { active: true, removedAt: undefined, removedEmail: undefined });
    say?.(`${a.name} is back on Dispatch and can sign in again.`);
  };
  return <Panel span={4} title="Remove someone from Dispatch" meta="They can't sign in and drop off every list. Their calls, notes, sales and history stay.">
    <div className="rmpick">
      <select value="" onChange={e => setWho(can.find(a => a.id === e.target.value) ?? null)} aria-label="Who to remove">
        <option value="">Pick a person…</option>{can.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </div>
    {gone.length > 0 && <><h4 className="rmh">Removed</h4><ul className="rmlist">{gone.map(a => <li key={a.id}>
      <b>{a.name}</b><span className="muted">removed {new Date(a.removedAt!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}{a.removedEmail ? ` · ${a.removedEmail}` : ''}</span>
      <button className="btn sm" disabled={busy === a.id} onClick={() => void restore(a)}>{busy === a.id ? 'Bringing back…' : 'Bring back'}</button></li>)}</ul></>}
    {who && <RemoveDialog t={t} a={who} lib={lib} now={now} say={say} onClose={() => setWho(null)} />}
  </Panel>;
}

function RemoveDialog({ t, a, lib, now, say, onClose }: { t: Team; a: AgentSetting; lib?: Library; now: number; say?: (m: string) => void; onClose: () => void }) {
  const [count, setCount] = useState<{ all: number; sold: number } | null>(null);
  const [where, setWhere] = useState<'library' | 'agent' | 'keep'>('library');
  const [to, setTo] = useState<AgentId | ''>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const others = byName(t.team.agents.filter(x => x.active && x.id !== a.id));
  const under = t.team.agents.filter(x => x.leadId === a.id);
  useEffect(() => {
    let live = true;
    lib?.contactsOf(a.id, now).then(cs => { if (live) setCount({ all: cs.length, sold: cs.filter(c => tagKind(c.tag) === 'sold').length }); }).catch(() => live && setCount({ all: 0, sold: 0 }));
    return () => { live = false; };
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = a.name.split(' ')[0];
  const go = async () => {
    setBusy(true); setErr('');
    try {
      let note = '';
      if (lib && where === 'library') { const r = await lib.retire(a.id, a.name, Date.now()); note = ` ${r.moved} contacts went to the library's Aged tab${r.kept ? `; ${r.kept} sold clients stay on ${first}'s record` : ''}.`; }
      if (lib && where === 'agent' && to) {
        const dest = t.team.agents.find(x => x.id === to)!;
        const [mine, theirs] = await Promise.all([lib.contactsOf(a.id, now), lib.contactsOf(to, now)]);
        const pick = mine.filter(c => tagKind(c.tag) !== 'sold');
        let n = 0; const lines = planTransfer(pick, { name: a.name }, { name: dest.name, states: dest.states }, theirs, { now, tz: TZ, nextId: i => `c-${Date.now().toString(36)}-x${i}` });
        n = await lib.transfer(a.id, to, dest.name, lines);
        note = ` ${n} contacts moved to ${dest.name}${lines.length - n ? ` (${lines.length - n} skipped: already on their list or not licensed there)` : ''}.`;
      }
      const r = await patchAgent(a.id, 'remove');
      if (r.error || !r.agent) throw new Error(r.error ?? 'Could not remove them.');
      t.setAgent(a.id, { active: false, removedAt: r.agent.removedAt, removedEmail: r.agent.removedEmail });
      for (const k of under) t.setAgent(k.id, { leadId: a.leadId ?? null });
      say?.(`${a.name} is off Dispatch.${note}`);
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <Dialog title={`Remove ${a.name}?`} onClose={onClose}>
    <ul className="rmwhat">
      <li>{first} can&apos;t sign in anymore and comes off every list, picker and leaderboard.</li>
      <li>Every call, note, text, sale and presentation stays. Sales still count in Results.</li>
      {under.length > 0 && <li>{under.map(x => x.name.split(' ')[0]).join(', ')} move{under.length === 1 ? 's' : ''} up to {a.leadId ? t.team.agents.find(x => x.id === a.leadId)?.name ?? 'the top' : 'the top'} in the leadership tree.</li>}
      <li>You can bring {first} back anytime from this page.</li>
    </ul>
    <h4 className="rmh">{count ? `${first}'s ${count.all.toLocaleString('en-US')} contacts${count.sold ? ` (${count.sold} sold clients stay on their record)` : ''}` : `Counting ${first}'s contacts…`}</h4>
    <div className="rmopts">
      <label><input type="radio" checked={where === 'library'} onChange={() => setWhere('library')} /> Back to the library, Aged tab, with notes and history <span className="muted">(recommended)</span></label>
      <label><input type="radio" checked={where === 'agent'} onChange={() => setWhere('agent')} /> Move them to
        <select value={to} onChange={e => { setTo(e.target.value as AgentId); setWhere('agent'); }}><option value="">pick an agent</option>{others.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label><input type="radio" checked={where === 'keep'} onChange={() => setWhere('keep')} /> Leave them on {first}&apos;s record for now</label>
    </div>
    {err && <p className="err">{err}</p>}
    <div className="row2 dlfoot"><span /><span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn danger" disabled={busy || (where === 'agent' && !to)} onClick={() => void go()}>{busy ? 'Removing…' : `Remove ${first}`}</button></span></div>
  </Dialog>;
}
