'use client';
// Settings > Calling & texting > Claude connector (George, 2026-12-01): a link that lets a Claude task text contacts
// through Dispatch and read the replies (MCP server at /api/mcp/<secret>). Shown once when made; turn it off any time.
import { useEffect, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { Panel } from './charts';

type Key = { id: string; agent: string; label: string; at: number; tail: string; lastUsed?: number };
async function call(method: 'GET' | 'POST', body?: unknown) {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/mcp-key', { method, headers: { 'Content-Type': 'application/json', ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `Failed (${r.status})`); return j;
}
const when = (t?: number) => t ? new Date(t).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';

export function ClaudeConnector({ agents, me }: { agents: { id: string; name: string; twilioText?: boolean }[]; me: string }) {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [err, setErr] = useState('');
  const [fresh, setFresh] = useState('');
  const [who, setWho] = useState(me);
  const [busy, setBusy] = useState(false);
  const load = () => { if (LIVE) call('GET').then(j => setKeys(j.keys), e => setErr((e as Error).message)); else setKeys([]); };
  useEffect(load, []);
  const make = async () => {
    setBusy(true); setErr('');
    try { const j = await call('POST', { agent: who, label: 'Claude' }); setFresh(j.url); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const name = (id: string) => agents.find(a => a.id === id)?.name ?? id;
  return <Panel span={4} title="Claude connector" meta="Lets a Claude task text contacts from Dispatch and read their replies">
    <div className="setform">
      <p className="hint">Make a link, then in Claude go to Settings &gt; Connectors &gt; Add custom connector and paste it. Claude gets three tools: send a text, read a thread, list the numbers. It never texts anyone who replied STOP.</p>
      <label>Texts go out as</label>
      <select value={who} onChange={e => setWho(e.target.value)} style={{ maxWidth: 220 }} aria-label="Texts go out as">
        {agents.filter(a => a.twilioText).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <div><button className="btn primary sm" disabled={busy || !LIVE} onClick={() => void make()}>{busy ? 'Making…' : 'Make a connector link'}</button>
        {!LIVE && <span className="hint"> Live app only.</span>}</div>
      {fresh && <div className="booklink"><code>{fresh}</code><button className="btn sm" onClick={() => void navigator.clipboard?.writeText(fresh)}>Copy</button>
        <p className="hint">Copy it now. It won&rsquo;t be shown again. Anyone with this link can text as {name(who)}, so keep it private.</p></div>}
      {err && <p className="warnline">{err}</p>}
      {keys && keys.length > 0 && <table className="rt"><thead><tr><th>Link</th><th>Texts as</th><th>Made</th><th>Last used</th><th /></tr></thead><tbody>
        {keys.map(k => <tr key={k.id}><td>…{k.tail}</td><td>{name(k.agent)}</td><td>{when(k.at)}</td><td>{when(k.lastUsed)}</td>
          <td><button className="linkish danger" onClick={() => { void call('POST', { off: k.id }).then(load, e => setErr((e as Error).message)); }}>Turn off</button></td></tr>)}
      </tbody></table>}
    </div>
  </Panel>;
}
