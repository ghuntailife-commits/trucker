'use client';
// "Get Telnyx numbers" (George, 2026-11-30): like Twilio's "Get local numbers". Counts the team's contacts by area
// code, suggests the busiest area codes the Telnyx numbers don't cover yet, finds one real number for each, shows
// the cost, and buys only after "Buy". At most 20 at a time (ramp up slowly so carriers trust the new numbers).
import { useEffect, useMemo, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { liveLoad } from '../../src/live/kvStore';
import { storageKey } from '../../src/app-store/agentSeeds';
import type { AgentId, AgentSetting } from '../../src/team/agents';
import { planNumbers } from '../../src/twilio/plan';
import { Dialog } from './shared';

async function api<T>(body: unknown): Promise<T> {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/telnyx/numbers', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Something went wrong (${r.status})`);
  return j;
}
const fmt = (p: string) => { const d = p.replace(/\D/g, '').slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };
type Found = { areaCode: string; phone: string; monthly: number; upfront: number; error?: string };

export function TelnyxNumbersDialog({ owned, agents, onDone, onClose }: { owned: string[]; agents: AgentSetting[]; onDone: (numbers: string[]) => void; onClose: () => void }) {
  const [phones, setPhones] = useState<string[] | null>(null);
  const [count, setCount] = useState(10);
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [done, setDone] = useState<string[] | null>(null);
  useEffect(() => {
    if (!LIVE) { setPhones([]); return; }
    (async () => {
      const all: string[] = [];
      for (const a of agents) {
        const d = await liveLoad<{ contacts?: { phone?: string }[] }>(storageKey(a.id as AgentId)).catch(() => null);
        for (const c of d?.contacts ?? []) if (c.phone) all.push(c.phone);
      }
      setPhones(all);
    })().catch(e => setErr((e as Error).message));
  }, [agents]);
  const plan = useMemo(() => (phones ? planNumbers(phones, owned, count, Number.MAX_SAFE_INTEGER) : null), [phones, owned, count]);
  const targets = plan?.areas ?? [];
  const find = async () => {
    setErr(''); setBusy('Finding numbers (about a second each)…');
    try { setFound((await api<{ found: Found[] }>({ action: 'search', areaCodes: targets.map(t => t.areaCode) })).found); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const avail = (found ?? []).filter(f => f.phone);
  const monthly = avail.reduce((t, f) => t + f.monthly, 0), upfront = avail.reduce((t, f) => t + f.upfront, 0);
  const buy = async () => {
    setErr(''); setBusy(`Buying ${avail.length} numbers…`);
    try { const r = await api<{ ordered: string[]; numbers: string[] }>({ action: 'buy', numbers: avail.map(f => f.phone) }); setDone(r.ordered); onDone(r.numbers); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  if (done) return <Dialog title={`Bought ${done.length} Telnyx number${done.length === 1 ? '' : 's'}`} onClose={onClose}>
    <p>{done.map(fmt).join(', ')}</p>
    <p className="hint">They&rsquo;re set up for Dispatch calls and start being used within a minute or two. Add them to freecallerregistry.com so phones don&rsquo;t label them spam.</p>
    <div className="bar"><button className="btn" onClick={() => void navigator.clipboard?.writeText(done.map(d => d.replace(/\D/g, '').slice(-10)).join('\n'))}>Copy for the registry</button>
      <button className="btn primary" onClick={onClose}>Done</button></div>
  </Dialog>;
  return <Dialog title="Get Telnyx numbers" onClose={onClose}>
    {!phones ? <p className="hint">Counting the team&rsquo;s contacts by area code…</p> : !found ? <>
      <p>The busiest area codes in the team&rsquo;s contacts that your Telnyx numbers don&rsquo;t cover yet, one number each.</p>
      <div className="setform"><label>How many</label>
        <select value={count} onChange={e => setCount(Number(e.target.value))} aria-label="How many numbers" style={{ maxWidth: 120 }}>{[5, 10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}</select></div>
      <p className="hint">{targets.map(t => `${t.areaCode} ${t.state} (${t.contacts})`).join(' · ') || 'Nothing new to cover.'}</p>
      <p className="hint">Go slowly with new numbers: about 10 to 20 a week keeps carriers from flagging them.</p>
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!targets.length || !!busy} onClick={() => void find()}>{busy || `Find ${targets.length} numbers`}</button></div>
    </> : <>
      <table className="aispend"><thead><tr><th>Area code</th><th>Number</th><th>Monthly</th></tr></thead>
        <tbody>{found.map(f => <tr key={f.areaCode}><td>{f.areaCode}</td><td>{f.phone ? fmt(f.phone) : <span className="muted">{f.error ? `Search failed: ${f.error}` : 'None available in this area code right now'}</span>}</td><td>{f.phone ? `$${f.monthly.toFixed(2)}` : ''}</td></tr>)}</tbody></table>
      <p className="hint">{avail.length} numbers · about ${upfront.toFixed(2)} today, then ${monthly.toFixed(2)} a month, charged to your Telnyx balance.</p>
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!avail.length || !!busy} onClick={() => void buy()}>{busy || `Buy ${avail.length} numbers`}</button></div>
    </>}
    {err && <p className="preview err">{err}</p>}
  </Dialog>;
}
