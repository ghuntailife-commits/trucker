'use client';
// Settings > Team > Add agent (George, 2026-11-30). Name, sign-in email, who they're under, goal and licensed
// states. Saves straight away (the sign-in list and team settings), then says how they sign in.
import { useState } from 'react';
import { db } from '../../src/live/supabase';
import { parseState } from '../../src/contacts/states';
import type { AgentSetting } from '../../src/team/agents';
import { Dialog } from './shared';

export const newAgentId = (name: string, taken: string[]) => {
  const base = name.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'agent';
  let id = base, n = 2; while (taken.includes(id)) id = `${base}${n++}`;
  return id;
};

export function AddAgentDialog({ agents, onAdded, onClose }: { agents: AgentSetting[]; onAdded: (a: AgentSetting) => void; onClose: () => void }) {
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [lead, setLead] = useState('george');
  const [team, setTeam] = useState<'Direct' | 'Greater'>('Direct'), [goal, setGoal] = useState('10000'), [states, setStates] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState<AgentSetting | null>(null);
  const parsed = states.split(/[,\s]+/).filter(Boolean).map(s => parseState(s)?.name).filter((x): x is string => !!x);
  const ok = name.trim().length > 1 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const save = async () => {
    setBusy(true); setErr('');
    const id = newAgentId(name, agents.map(a => a.id));
    const g = { team, states: parsed, goal: Math.round(Number(goal.replace(/[$,\s]/g, ''))) || 10000 };
    const { data } = await db().auth.getSession();
    const r = await fetch('/api/admin/agent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ id, name: name.trim(), email: email.trim(), lead: lead || null, agent: g }) });
    const j = await r.json().catch(() => ({})) as { error?: string };
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? `Could not add (${r.status})`); return; }
    const a: AgentSetting = { id, name: name.trim(), team, role: 'agent', leadId: lead || null, states: g.states, goal: g.goal,
      quo: false, quoNumber: '', coaching: true, active: true };
    onAdded(a); setDone(a);
  };
  if (done) return <Dialog title={`${done.name} is on Dispatch`} onClose={onClose}>
    <p>Send {done.name} these steps:</p>
    <ol>
      <li>Go to <b>dispatchdialer.com</b>.</li>
      <li>Type <b>{email.trim().toLowerCase()}</b> and press <b>Email me a sign-in link</b>, then open the link from that inbox.</li>
      <li>Their Today list starts empty. Send them contacts from the <b>Contact library</b>.</li>
    </ol>
    <p className="hint">Google sign-in only works for Gmail addresses you&rsquo;ve added as test users in Google Cloud; the email link works for any address. Dispatch calling, texting and Quo are off for them until you turn them on in Settings &gt; Calling &amp; texting.</p>
    <div className="bar"><button className="btn primary" onClick={onClose}>Done</button></div>
  </Dialog>;
  return <Dialog title="Add an agent" onClose={onClose}>
    <div className="setform">
      <label>Name</label><input value={name} onChange={e => setName(e.target.value)} placeholder="First name (and last initial if two share it)" autoFocus aria-label="Name" />
      <label>Sign-in email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@gmail.com" aria-label="Sign-in email" />
      <label>Under</label><select value={lead} onChange={e => setLead(e.target.value)} aria-label="Who they are under">
        <option value="">Nobody</option>{agents.filter(a => a.role === 'admin' || a.role === 'lead').map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <label>Team</label><select value={team} onChange={e => setTeam(e.target.value as 'Direct' | 'Greater')} aria-label="Team"><option>Direct</option><option>Greater</option></select>
      <label>Monthly goal</label><input className="money" inputMode="decimal" value={goal} onChange={e => setGoal(e.target.value)} aria-label="Monthly goal" style={{ maxWidth: 120 }} />
      <label>Licensed states</label><input value={states} onChange={e => setStates(e.target.value)} placeholder="TN, FL, GA" aria-label="Licensed states" />
      {states && <p className="hint">{parsed.length ? parsed.join(', ') : 'No states recognized yet'}</p>}
    </div>
    {err && <p className="preview err">{err}</p>}
    <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!ok || busy} onClick={() => void save()}>{busy ? 'Adding…' : 'Add agent'}</button></div>
  </Dialog>;
}
