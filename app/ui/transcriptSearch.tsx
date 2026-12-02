'use client';
// Coaching > Search transcripts (George, 2026-12-02): find anything said on a call or in a presentation, like a
// medication or a doctor's name. Searches the whole transcript, not just Claude's notes.
import { Fragment, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { matchContact } from '../../src/quo/quo';
import { LIVE } from '../../src/live/supabase';
import { searchTranscripts } from '../../src/live/coachClient';
import { searchWords, type TranscriptHit } from '../../src/coach/search';
import { Panel } from './charts';
import { TZ } from './shared';

const md = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric', year: '2-digit', hour: 'numeric', minute: '2-digit' });
const phoneTxt = (p: string) => { const d = p.replace(/\D/g, '').slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The snippet with the search words marked. */
function Marked({ text, q }: { text: string; q: string }) {
  const ws = searchWords(q);
  if (!ws.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${ws.map(esc).join('|')})`, 'gi'));
  return <>{parts.map((p, i) => i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>)}</>;
}

export function TranscriptSearch({ me, who, agents, contacts }: { me: AgentSetting; who: string; agents: AgentSetting[]; contacts: Contact[] }) {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ error?: string; hits?: TranscriptHit[]; more?: boolean; total?: number; missing?: number } | null>(null);
  const run = async () => {
    const t = q.trim();
    if (t.length < 2) return;
    if (!LIVE) { setShown(t); setRes({ hits: [], total: 0 }); return; }
    setBusy(true); setShown(t);
    const r = await searchTranscripts(who, t, 365);
    setBusy(false); setRes(r);
  };
  const clear = () => { setQ(''); setShown(''); setRes(null); };
  const name = (id: string) => agents.find(a => a.id === id)?.name ?? id;
  const whoOf = (h: TranscriptHit) => { const x = h.agentId === me.id ? matchContact(contacts, h.phone) : undefined; return x ? `${x.first} ${x.last}` : h.title || phoneTxt(h.phone); };

  return <>
    <form className="tsearch" onSubmit={e => { e.preventDefault(); void run(); }}>
      <input className="input" type="search" value={q} onChange={e => { setQ(e.target.value); if (!e.target.value) clear(); }}
        placeholder="Search everything said on calls and presentations: a medication, a doctor, a name…" aria-label="Search transcripts" />
      <button className="btn sm primary" disabled={busy || q.trim().length < 2}>{busy ? 'Searching…' : 'Search'}</button>
      {res && <button type="button" className="btn sm" onClick={clear}>Clear</button>}
    </form>
    {res && <div className="rgrid tsearchres"><Panel span={4} title={`“${shown}” in transcripts`}
      meta={res.error ? undefined : `${res.total ?? 0} found · last 12 months${who === 'all' ? ' · everyone' : who !== me.id ? ` · ${name(who)}` : ''}`}>
      {res.error && <p className="warnline pad16">{res.error}</p>}
      {!res.error && !res.hits?.length && <p className="hint pad16">{LIVE ? 'Not said in any call or presentation transcript in the last 12 months.' : 'Demo: searching works once real transcripts come in.'}</p>}
      <div className="przlist">{(res.hits ?? []).map(h => <article key={h.id} className="prz on">
        <div className="przhead"><span className="muted">{md.format(h.at)}</span>{who === 'all' && <span>{name(h.agentId)}</span>}
          <b>{whoOf(h)}</b><span className={`spill mini ${h.kind === 'pres' ? 'amber' : 'grey'}`}>{h.kind === 'pres' ? 'Presentation' : 'Call'}</span>
          <span className="przsum" />{h.doc && <a href={h.doc} target="_blank" rel="noreferrer">Open the transcript</a>}</div>
        <div className="przbody">{h.snippets.map((s, i) => <p key={i} className="tsnip"><Marked text={s} q={shown} /></p>)}</div>
      </article>)}</div>
      {res.more && <p className="hint pad16">Showing the newest 100. Add another word to narrow it down.</p>}
      {!!res.missing && <p className="hint pad16">{res.missing} older presentation{res.missing === 1 ? ' isn’t' : 's aren’t'} searchable yet. Dispatch is fetching their full transcripts; clicking Check now on the Presentations tab speeds it up.</p>}
    </Panel></div>}
  </>;
}
