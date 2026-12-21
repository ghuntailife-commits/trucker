'use client';
// Settings > Agents: new agents who asked to join (George, 2026-12-14). Approve puts them on the team with Dispatch
// calling on (Telnyx); the same Approve is in the email Dispatch sends George.
import { useEffect, useState } from 'react';
import { db } from '../../src/live/supabase';
import { agentFor, type Signup } from '../../src/signup/signupClient';
import type { AgentSetting } from '../../src/team/agents';
import { Panel } from './charts';

async function api(method: 'GET' | 'POST', body?: unknown) {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/admin/signups', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}
const phone = (p: string) => p.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3');

export function Signups({ onApproved }: { onApproved?: (a: AgentSetting) => void }) {
  const [list, setList] = useState<Signup[]>([]);
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [leads, setLeads] = useState<{ agent_id: string; name: string }[]>([]), [under, setUnder] = useState<Record<string, string>>({});
  const load = async () => { const { ok, j } = await api('GET'); if (ok) { setList(j.signups ?? []); setLeads([...(j.leads ?? [])].sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))); } };
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, []);
  const act = async (s: Signup, action: 'approve' | 'decline') => {
    setBusy(s.uid); setErr('');
    const lead = under[s.uid] || 'george';
    const { ok, j } = await api('POST', { uid: s.uid, action, lead });
    setBusy('');
    if (!ok) { setErr(j.error ?? 'Could not save.'); return; }
    if (action === 'approve' && j.agentId) onApproved?.(agentFor({ ...s, lead }, j.agentId));
    void load();
  };
  const pending = list.filter(s => s.status === 'pending'), done = list.filter(s => s.status !== 'pending').slice(0, 5);
  if (!list.length) return null;
  return (
    <Panel span={4} title={pending.length ? `Waiting to join (${pending.length})` : 'Recent sign-ups'}>
      {pending.map(s => (
        <div key={s.uid} className="signupreq">
          <div><b>{s.name}</b> <span className="muted">{s.email} · {phone(s.phone)}</span>
            <div className="muted">Licensed in {s.states.join(', ')} · {s.team}</div></div>
          <div className="bar"><select aria-label={`Who ${s.name} is under`} value={under[s.uid] || 'george'} onChange={e => setUnder(u => ({ ...u, [s.uid]: e.target.value }))}>
            {leads.map(l => <option key={l.agent_id} value={l.agent_id}>Under {l.name}</option>)}</select><button className="btn primary sm" disabled={!!busy} onClick={() => void act(s, 'approve')}>{busy === s.uid ? 'Saving…' : 'Approve'}</button>
            <button className="btn sm" disabled={!!busy} onClick={() => void act(s, 'decline')}>Decline</button></div>
        </div>))}
      {done.length > 0 && <p className="hint">{done.map(s => `${s.name}: ${s.status}`).join(' · ')}</p>}
      {pending.length > 0 && <p className="hint">Approving turns on Dispatch calling through Telnyx. Send them contacts from the Contact library after.</p>}
      {err && <p className="preview err">{err}</p>}
    </Panel>
  );
}
