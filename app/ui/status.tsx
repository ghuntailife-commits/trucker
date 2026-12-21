'use client';
// System status, admin only (George, 2026-11-27): is everything working for every agent, without waiting for someone
// to say something broke. Refreshes every minute.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Panel } from './charts';
import { db, LIVE } from '../../src/live/supabase';
import { linesFor, worst, type AgentRaw, type Level } from '../../src/status/check';
import type { Team } from '../../src/app-store/useTeam';

type Crash = { agent: string; at: number; message: string; stack: string; page: string; ua: string };
type Resp = { aiSpend?: { day: string; by: Record<string, { calls: number; usd: number }> }[]; now: number; build: string; agents: AgentRaw[]; crashes?: Crash[]; setup: { anthropic: boolean; google: boolean; quo: string[]; unassignedQuo: number; dbSize?: number | null }; error?: string };
const DOT: Record<Level, [string, string]> = { ok: ['All good', 'green'], warn: ['Look', 'amber'], bad: ['Problem', 'red'], off: ['Not used', 'grey'] };
const ORDER: Record<Level, number> = { bad: 0, warn: 1, ok: 2, off: 3 };

export function StatusPage({ t, embedded }: { t: Team; embedded?: boolean }) {
  const [r, setR] = useState<Resp | null>(null);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(0);
  const load = useCallback(async () => {
    if (!LIVE) { setErr('System status works on the live site (dispatchdialer.com), not in the demo.'); return; }
    try {
      const { data } = await db().auth.getSession();
      const res = await fetch('/api/admin/status', { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` }, cache: 'no-store' });
      const j = await res.json() as Resp;
      if (!res.ok || j.error) throw new Error(j.error ?? `Status failed (${res.status})`);
      setR(j); setErr(''); setAt(Date.now());
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); const id = setInterval(() => void load(), 60_000); return () => clearInterval(id); }, [load]);

  const name = useMemo(() => new Map(t.team.agents.map(a => [a.id, a.name])), [t.team.agents]);
  const missing = r ? r.agents.reduce((n, a) => n + (a.quo?.notesMissing ?? 0), 0) : 0;
  const [fixing, setFixing] = useState(false);
  const [fixMsg, setFixMsg] = useState('');
  const fix = async () => {
    setFixing(true); setFixMsg('');
    try {
      const { data } = await db().auth.getSession();
      const res = await fetch('/api/admin/status', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
      const j = await res.json() as { error?: string; fixed?: number; empty?: number; failed?: number; left?: number };
      if (!res.ok || j.error) throw new Error(j.error ?? `Failed (${res.status})`);
      setFixMsg(`${j.fixed} filled in, ${j.empty} were hang-ups with nothing to note${j.left ? `, ${j.left} still to go (click again)` : ''}`);
      void load();
    } catch (e) { setFixMsg((e as Error).message); } finally { setFixing(false); }
  };
  const rows = useMemo(() => (r ? r.agents.map(a => { const ls = linesFor(a, r.now, r.build); return { a, ls, w: worst(ls) }; })
    .sort((x, y) => ORDER[x.w] - ORDER[y.w] || (name.get(x.a.id) ?? x.a.id).localeCompare(name.get(y.a.id) ?? y.a.id)) : []), [r, name]);
  const counts = useMemo(() => { const c = { bad: 0, warn: 0, ok: 0, off: 0 }; for (const x of rows) c[x.w]++; return c; }, [rows]);

  return (
    <div className={embedded ? 'setpage' : 'respage setpage'}>
      <section className={embedded ? 'hero adminbar' : 'hero'}><div className="title">{!embedded && <><div className="eyebrow">Only you see this</div><h1>System status</h1></>}
        <p className="muted">{at ? `Checked ${new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · refreshes every minute` : 'Checking…'}{' '}
          <button className="linkish" onClick={() => void load()}>Check now</button></p></div>
        {r && <div className="cells">{(['bad', 'warn', 'ok'] as Level[]).map(l => <div className="cell" key={l}><span>{DOT[l][0]}</span><b className={l === 'bad' ? 'red' : l === 'warn' ? 'amber' : 'green'}>{counts[l]}</b></div>)}</div>}
      </section>
      {err && <p className="preview err">{err}</p>}
      {r && <div className="rgrid">
        {!!r.crashes?.length && <Panel span={4} title="Screen errors (last 7 days)" meta={<span className="spill red">{r.crashes.length}</span>}
          foot="The newest error per agent. They saw a Reload button; nothing saved was lost.">
          <div className="stlines">{r.crashes.map(c => <div key={c.agent + c.at}><b>{c.agent}</b> · {new Date(c.at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {c.page}
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, margin: '4px 0 10px' }}>{c.message}{'\n'}{c.stack.split('\n').slice(1, 5).join('\n')}</pre></div>)}</div>
        </Panel>}
        <Panel span={4} title="Setup" meta={<span className={`spill ${r.setup.anthropic && r.setup.google ? 'green' : 'amber'}`}>{r.setup.anthropic && r.setup.google ? 'All set' : 'Look'}</span>}>
          <div className="stlines">
            <Ln l={r.setup.anthropic ? 'ok' : 'bad'} label="Claude AI" d={r.setup.anthropic ? 'Key is set: call notes, call briefs and coaching work' : 'ANTHROPIC_API_KEY is missing on Vercel'} />
            <Ln l={r.setup.google ? 'ok' : 'warn'} label="Google sign-in & Calendar" d={r.setup.google ? 'Google keys are set' : 'Google keys are missing on Vercel'} />
            <Ln l={r.setup.quo.length ? 'ok' : 'warn'} label="Quo workspaces" d={r.setup.quo.length ? r.setup.quo.map(id => name.get(id) ?? id).join(', ') : 'None set up'} />
            {missing > 0 && <Ln l="warn" label="Missing AI notes" d={<>{missing} call{missing === 1 ? '' : 's'} this week {missing === 1 ? 'has' : 'have'} no AI notes yet. They are retried every morning, or{' '}
              <button className="linkish" disabled={fixing} onClick={() => void fix()}>{fixing ? 'filling in…' : 'fill them in now'}</button>{fixMsg && <> · {fixMsg}</>}</>} />}
            <Ln l={r.setup.dbSize == null ? 'warn' : r.setup.dbSize > 6e9 ? 'warn' : 'ok'} label="Database size" d={r.setup.dbSize == null ? 'Run dispatch-speed-indexes-2.sql in Supabase to see it' : `${(r.setup.dbSize / 1e9).toFixed(2)} GB${r.setup.dbSize > 6e9 ? ' · getting full, time for cleanup or a bigger disk' : ''}`} />
            {r.setup.unassignedQuo > 0 && <Ln l="warn" label="Quo calls with no agent" d={`${r.setup.unassignedQuo} calls this week came from a number no agent has in Settings > Team`} />}
          </div>
        </Panel>
        <AiSpend days={r.aiSpend ?? []} />
        <Backups names={Object.fromEntries(name)} />
        {rows.map(({ a, ls, w }) => (
          <Panel key={a.id} span={2} title={name.get(a.id) ?? a.id} meta={<span className={`spill ${DOT[w][1]}`}>{DOT[w][0]}</span>}
            foot={<>{a.email ?? 'No sign-in email'}{a.role !== 'agent' ? ` · ${a.role}` : ''}</>}>
            <div className="stlines">{ls.map(l => <Ln key={l.label} l={l.level} label={l.label} d={l.detail} />)}</div>
            {a.quo && <QuoCheck agent={a.id} />}
          </Panel>
        ))}
      </div>}
    </div>
  );
}

/** "Check Quo": asks Quo about this agent's workspace and says in plain words what is wrong (George, 2026-11-30). */
function QuoCheck({ agent }: { agent: string }) {
  const [st, setSt] = useState<{ busy?: boolean; error?: string; findings?: { level: 'ok' | 'warn' | 'bad'; text: string }[] }>({});
  const run = async () => {
    setSt({ busy: true });
    try {
      const { data } = await db().auth.getSession();
      const res = await fetch(`/api/quo/check?agent=${encodeURIComponent(agent)}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` }, cache: 'no-store' });
      const j = await res.json() as { error?: string; findings?: { level: 'ok' | 'warn' | 'bad'; text: string }[] };
      setSt(res.ok ? { findings: j.findings ?? [] } : { error: j.error ?? 'The check failed.' });
    } catch (e) { setSt({ error: (e as Error).message }); }
  };
  return <div className="quocheck">
    <button className="btn sm" onClick={run} disabled={st.busy}>{st.busy ? 'Checking Quo…' : st.findings ? 'Check Quo again' : 'Check Quo'}</button>
    {st.error && <p className="warnline" role="alert">{st.error}</p>}
    {st.findings && <div className="stlines">{st.findings.map((f, i) => <div key={i} className={`stline ${f.level}`}><i aria-label={DOT[f.level][0]} /><span>{f.text}</span></div>)}</div>}
  </div>;
}

function Ln({ l, label, d }: { l: Level; label: string; d: React.ReactNode }) {
  return <div className={`stline ${l}`}><i aria-label={DOT[l][0]} /><b>{label}</b><span>{d}</span></div>;
}

/** AI spend by feature (George, 2026-11-29): today, last 7 days and the month, from Dispatch's own count. */
function AiSpend({ days }: { days: { day: string; by: Record<string, { calls: number; usd: number }> }[] }) {
  const fmtDay = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const today = fmtDay(Date.now()), weekAgo = fmtDay(Date.now() - 6 * 86_400_000), month = today.slice(0, 7);
  const sum = (keep: (d: string) => boolean) => {
    const out = new Map<string, { calls: number; usd: number }>();
    for (const d of days) if (keep(d.day)) for (const [f, t] of Object.entries(d.by ?? {})) { const o = out.get(f) ?? { calls: 0, usd: 0 }; out.set(f, { calls: o.calls + (t.calls || 0), usd: o.usd + (t.usd || 0) }); }
    return out;
  };
  const cols = [sum(d => d === today), sum(d => d >= weekAgo), sum(d => d.startsWith(month))];
  const feats = [...cols[2].keys()].sort((a, b) => (cols[2].get(b)?.usd ?? 0) - (cols[2].get(a)?.usd ?? 0));
  const usd = (n: number | undefined) => `$${(n ?? 0).toFixed(2)}`;
  const total = (m: Map<string, { usd: number }>) => [...m.values()].reduce((t, x) => t + x.usd, 0);
  return <Panel span={4} title="AI spend by feature" meta={<span className="spill grey">{usd(total(cols[0]))} today</span>}
    foot="Dispatch's own estimate from list prices, counted since Nov 29. Anthropic's Console (Usage and Cost) has the exact bill.">
    {feats.length ? <table className="aispend"><thead><tr><th>Feature</th><th>Today</th><th>Last 7 days</th><th>This month</th><th>Calls this month</th></tr></thead>
      <tbody>{feats.map(f => <tr key={f}><td>{f}</td><td>{usd(cols[0].get(f)?.usd)}</td><td>{usd(cols[1].get(f)?.usd)}</td><td>{usd(cols[2].get(f)?.usd)}</td><td>{cols[2].get(f)?.calls ?? 0}</td></tr>)}
        <tr><td><b>Total</b></td><td><b>{usd(total(cols[0]))}</b></td><td><b>{usd(total(cols[1]))}</b></td><td><b>{usd(total(cols[2]))}</b></td><td /></tr></tbody></table>
      : <p className="hint">Nothing counted yet. It fills in as Dispatch uses Claude (call notes, briefs, coaching).</p>}
  </Panel>;
}

type BackupFile = { name: string; at: string; bytes: number };
type BackupList = { key: string; parts: number; bytes: number; updated: string; contacts: number };
const KEY_LABEL = (key: string, names: Record<string, string>) => {
  const m = /^dispatch-(agent|inbox)-(.+)$/.exec(key);
  if (key === 'dispatch-library-v1') return 'Contact library';
  if (key === 'trucker-team-v1') return 'Team settings';
  if (m) return `${names[m[2]] ?? m[2]}: ${m[1] === 'agent' ? 'contacts and results' : 'inbox'}`;
  return key;
};
const MAIN = (k: string) => k === 'dispatch-library-v1' || k === 'trucker-team-v1' || /^dispatch-agent-/.test(k);

/** Nightly backups (George, 2026-12-03): every saved list, kept 14 days. Pick a night, pick lists, restore. */
function Backups({ names }: { names: Record<string, string> }) {
  const [files, setFiles] = useState<BackupFile[] | null>(null);
  const [err, setErr] = useState('');
  const [file, setFile] = useState('');
  const [lists, setLists] = useState<BackupList[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [sure, setSure] = useState(false);
  const call = async (url: string, body?: unknown) => {
    const { data } = await db().auth.getSession();
    const res = await fetch(url, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error ?? `Failed (${res.status})`);
    return j;
  };
  const load = useCallback(async () => { try { setFiles((await call('/api/admin/backups')).backups); setErr(''); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const open = async (f: string) => {
    setFile(f); setLists(null); setPick(new Set()); setMsg(''); setSure(false);
    if (!f) return;
    try { setLists((await call(`/api/admin/backups?file=${encodeURIComponent(f)}`)).lists); } catch (e) { setErr((e as Error).message); }
  };
  const now = async () => { setBusy('backup'); setMsg(''); try { const j = await call('/api/admin/backups', { action: 'backup' }); setMsg(`Backed up ${j.rows} saved lists (${(j.bytes / 1e6).toFixed(1)} MB).`); void load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); } };
  const restore = async () => {
    setBusy('restore'); setSure(false);
    try { const j = await call('/api/admin/backups', { action: 'restore', file, keys: [...pick] }); setMsg(`Restored ${pick.size} list${pick.size === 1 ? '' : 's'}. What was there before is saved too, in case you want it back. Ask anyone with Dispatch open to reload.`); setPick(new Set()); void load(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const night = (f: BackupFile) => /^kv-/.test(f.name) ? `Night of ${f.name.slice(3, 13)}` : `Copy saved before a restore, ${new Date(Number(f.name.replace(/\D/g, ''))).toLocaleString('en-US')}`;
  const shown = (lists ?? []).filter(l => more || MAIN(l.key)).sort((a, b) => Number(b.key === 'dispatch-library-v1') - Number(a.key === 'dispatch-library-v1') || KEY_LABEL(a.key, names).localeCompare(KEY_LABEL(b.key, names)));
  return <Panel span={4} title="Backups" meta={files ? <span className="spill grey">{files.filter(f => /^kv-/.test(f.name)).length} nights</span> : undefined}
    foot="Every saved list is copied at 2 AM each night and kept 14 days. Restoring only puts back the lists you tick.">
    {err && <p className="warnline" role="alert">{err}</p>}
    <div className="bkrow">
      <select className="input" value={file} onChange={e => void open(e.target.value)} aria-label="Pick a backup">
        <option value="">{files === null ? 'Loading backups…' : files.length ? 'Pick a backup to look inside' : 'No backups yet (the first runs tonight)'}</option>
        {(files ?? []).map(f => <option key={f.name} value={f.name}>{night(f)} · {(f.bytes / 1e6).toFixed(1)} MB</option>)}
      </select>
      <button className="btn sm" disabled={!!busy} onClick={() => void now()}>{busy === 'backup' ? 'Backing up…' : 'Back up now'}</button>
    </div>
    {msg && <p className="hint">{msg}</p>}
    {file && !lists && <p className="hint">Opening the backup…</p>}
    {lists && <>
      <div className="bklist">{shown.map(l => <label key={l.key} className="bkitem"><input type="checkbox" checked={pick.has(l.key)} onChange={e => setPick(x => { const s = new Set(x); if (e.target.checked) s.add(l.key); else s.delete(l.key); return s; })} />
        <b>{KEY_LABEL(l.key, names)}</b><span className="muted">{l.contacts ? `${l.contacts.toLocaleString('en-US')} contacts · ` : ''}saved {new Date(l.updated).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></label>)}</div>
      <button className="linkish" onClick={() => setMore(m => !m)}>{more ? 'Show only the main lists' : `Show everything in this backup (${lists.length})`}</button>
      <div className="bar left">
        {!sure ? <button className="btn" disabled={!pick.size || !!busy} onClick={() => setSure(true)}>Restore {pick.size || ''} picked</button>
          : <><span className="warnline">Put {pick.size} list{pick.size === 1 ? '' : 's'} back the way {pick.size === 1 ? 'it was' : 'they were'} that night? Changes made since then to {pick.size === 1 ? 'it' : 'them'} are replaced (a copy of now is kept).</span>
            <button className="btn danger" disabled={!!busy} onClick={() => void restore()}>{busy === 'restore' ? 'Restoring…' : 'Yes, restore'}</button>
            <button className="btn" onClick={() => setSure(false)}>Cancel</button></>}
      </div>
    </>}
  </Panel>;
}
