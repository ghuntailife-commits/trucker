'use client';
// Settings > Calling & texting > Telnyx (George, 2026-11-28): one button makes everything Dispatch needs at Telnyx
// and points the team's Telnyx numbers at Dispatch. Safe to press again (after buying more numbers, for example).
import { useEffect, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import type { AgentSetting } from '../../src/team/agents';
import { TelnyxNumbersDialog } from './telnyxNumbers';

interface Setup { numbers: string[]; at: string }
const fmt = (n: string) => { const d = n.replace(/\D/g, '').slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : n; };

async function call(method: 'GET' | 'POST') {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/telnyx/setup', { method, headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
  return await r.json().catch(() => ({ error: `Telnyx setup said ${r.status}` })) as { setup?: Setup | null; missing?: string[]; log?: (string | Record<string, string>)[]; errors?: Record<string, string>[]; error?: string };
}

export function TelnyxSetup({ agents }: { agents: AgentSetting[] }) {
  const [buying, setBuying] = useState(false);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [events, setEvents] = useState<Record<string, string>[]>([]);
  const [problems, setProblems] = useState<Record<string, string>[]>([]);
  const load = () => call('GET').then(j => { if (j.error) setMsg(j.error); setSetup(j.setup ?? null); setMissing(j.missing ?? []);
    setEvents((j.log ?? []).filter((x): x is Record<string, string> => typeof x === 'object')); setProblems(j.errors ?? []); });
  useEffect(() => {
    if (!LIVE) return;
    void load();
  }, []);
  const run = async () => {
    setBusy(true); setMsg('Setting up Telnyx…');
    const j = await call('POST');
    setBusy(false);
    if (j.error) { setMsg(`${j.error}${j.log?.length ? ` (done so far: ${j.log.join(', ')})` : ''}`); return; }
    setSetup(j.setup ?? null); setMsg((j.log ?? []).map(String).join(' · ') || 'Done');
  };
  return <div className="txsetup">
    {missing.length > 0 && <p className="hint"><span className="spill amber">Needs keys</span> Add {missing.join(' and ')} in Vercel (Settings &gt; Environment Variables), redeploy, then come back here.</p>}
    {setup ? <p className="hint"><span className="spill green">Set up</span> {setup.numbers.length} Telnyx number{setup.numbers.length === 1 ? '' : 's'}: {setup.numbers.map(fmt).join(', ') || 'none yet'}.</p>
      : !missing.length && <p className="hint"><span className="spill amber">Not set up yet</span> Press the button once. It takes about 10 seconds.</p>}
    <button className="btn sm" disabled={busy || missing.length > 0 || !LIVE} onClick={() => void run()}>{busy ? 'Setting up…' : setup ? 'Set up again (after buying numbers)' : 'Set up Telnyx'}</button>
    {setup && <button className="btn sm" disabled={busy || !LIVE} onClick={() => setBuying(true)} style={{ marginLeft: 8 }}>Get Telnyx numbers…</button>}
    {buying && setup && <TelnyxNumbersDialog owned={setup.numbers} agents={agents} onClose={() => setBuying(false)} onDone={numbers => setSetup({ ...setup, numbers })} />}
    {msg && <p className="hint" role="status">{msg}</p>}
    {setup && (() => {
      const today = new Date().toDateString();
      // 'Call has already ended' = the person hung up a moment before Dispatch's next step; harmless, so not counted (George, 2026-12-01)
      const todays = problems.filter(e => new Date(e.at).toDateString() === today && !/already ended/i.test(e.error ?? ''));
      const line = (e: Record<string, string>, i: number) => <li key={i} className={e.error || e.type?.startsWith('refused') ? 'bad' : ''}>
        <b>{new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</b> {e.type}{e.k ? ` (${e.k})` : ''}
        {e.from || e.to ? ` · ${e.from ?? ''} → ${e.to ?? ''}` : ''}{e.cause ? ` · ${e.cause}` : ''}{e.error ? ` · ${e.error}` : ''}</li>;
      return <>
        <p className="hint">{todays.length ? <span className="spill red">{todays.length} Telnyx problem{todays.length === 1 ? '' : 's'} today</span> : <span className="spill green">No Telnyx problems today</span>}</p>
        {problems.length > 0 && <details className="txlog"><summary>Telnyx problems ({problems.length}, newest first)</summary><ul>{problems.map(line)}</ul></details>}
        <details className="txlog">
          <summary>Recent Telnyx events ({events.length}) <button className="linkish" onClick={e => { e.preventDefault(); void load(); }}>Refresh</button></summary>
          {events.length ? <ul>{events.map(line)}</ul> : <p className="hint">Nothing from Telnyx yet. A test call should show here within seconds.</p>}
        </details>
      </>;
    })()}
  </div>;
}
