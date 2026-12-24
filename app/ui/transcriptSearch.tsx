'use client';
// Coaching > Search transcripts (George, 2026-12-02): find anything said on a call or in a presentation, like a
// medication or a doctor's name. Searches the whole transcript, not just Claude's notes.
import { Fragment, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { matchContact } from '../../src/quo/quo';
import { LIVE } from '../../src/live/supabase';
import { askCalls, searchTranscripts, type AskResult } from '../../src/live/coachClient';
import { isQuestion } from '../../src/coach/ask';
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

export function TranscriptSearch({ me, who, agents, contacts, onSpotter }: { me: AgentSetting; who: string; agents: AgentSetting[]; contacts: Contact[];
  /** questions about a client are answered in Spotter now (George, 2026-12-23); words to find stay here */ onSpotter?: (q: string) => void }) {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ error?: string; hits?: TranscriptHit[]; more?: boolean; total?: number; missing?: number } | null>(null);
  const [ask, setAsk] = useState<AskResult | null>(null);
  const asking = isQuestion(q);
  const search = async (t: string) => {
    setAsk(null);
    if (!LIVE) { setShown(t); setRes({ hits: [], total: 0 }); return; }
    setBusy(true); setShown(t);
    const r = await searchTranscripts(who, t, 365);
    setBusy(false); setRes(r);
  };
  const askIt = async (t: string, contactId?: string) => {
    setRes(null); setShown(t);
    if (!LIVE) { setAsk(demoAnswer()); return; }
    setBusy(true); setAsk(null);
    const r = await askCalls(who, t, contactId);
    setBusy(false); setAsk(r);
  };
  const run = async () => {
    const t = q.trim();
    if (t.length < 2) return;
    if (isQuestion(t) && onSpotter) onSpotter(t);
    else if (isQuestion(t)) await askIt(t); else await search(t);
  };
  const clear = () => { setQ(''); setShown(''); setRes(null); setAsk(null); };
  const name = (id: string) => agents.find(a => a.id === id)?.name ?? id;
  const whoOf = (h: TranscriptHit) => { const x = h.agentId === me.id ? matchContact(contacts, h.phone) : undefined; return x ? `${x.first} ${x.last}` : h.title || phoneTxt(h.phone); };

  return <>
    <form className="tsearch" onSubmit={e => { e.preventDefault(); void run(); }}>
      <input className="input" type="search" value={q} onChange={e => { setQ(e.target.value); if (!e.target.value) clear(); }}
        placeholder="Ask about a contact (“What medications is Maria taking?”) or search words said on calls…" aria-label="Ask or search transcripts" />
      <button className="btn sm primary" disabled={busy || q.trim().length < 2}>{busy ? (asking ? 'Reading…' : 'Searching…') : asking ? (onSpotter ? 'Ask Spotter' : 'Ask') : 'Search'}</button>
      {(res || ask) && <button type="button" className="btn sm" onClick={clear}>Clear</button>}
    </form>
    {!res && !ask && !busy && !q && <div className="askhints"><span className="hint">{onSpotter ? 'Questions about a client open in Spotter. Try:' : 'Try:'}</span>{['Who is Maria’s doctor?', 'What medications is Maria taking?', 'Did Maria mention kids?', 'Did Maria say yes to blood pressure?']
      .map(h => <button type="button" key={h} className="hint" onClick={() => setQ(h)}>{h}</button>)}</div>}
    {busy && asking && <p className="hint pad16">Reading every presentation and call with this contact…</p>}
    {ask && <AskPanel ask={ask} q={shown} who={who} name={name} onPick={id => void askIt(shown, id)} onWords={() => { void search(shown); }} />}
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

const dfmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });

/** What Ask your calls shows in the demo (made-up contact). */
export function demoAnswer(): AskResult {
  return { contact: { id: 'demo', agentId: 'demo', name: 'Maria Demo', phone: '(555) 010-0199' }, counts: { pres: 1, calls: 2 },
    answer: { found: true, answer: `(Demo) Lisinopril for blood pressure, prescribed by Dr. Lee at Valley Family Clinic in Springfield. She said no other medications.`,
      quotes: [{ source: 1, who: 'Client', quote: 'Just the lisinopril for my blood pressure. Dr. Lee over at Valley Family put me on it.' }, { source: 1, who: 'Client', quote: 'No, nothing else, just that one.' }] },
    sources: [{ n: 1, kind: 'pres', at: Date.now() - 3 * 86_400_000, label: 'Maria Demo - Globe Life presentation' }] };
}

function AskPanel({ ask, q, who, name, onPick, onWords }: { ask: AskResult; q: string; who: string; name: (id: string) => string; onPick: (id: string) => void; onWords: () => void }) {
  const src = new Map((ask.sources ?? []).map(s => [s.n, s]));
  const title = ask.contact ? `${ask.contact.name}${who === 'all' ? ` · ${name(ask.contact.agentId)}` : ''}` : 'Ask your calls';
  const read = ask.counts ? `Read ${ask.counts.pres} presentation${ask.counts.pres === 1 ? '' : 's'} and ${ask.counts.calls} call${ask.counts.calls === 1 ? '' : 's'}` : undefined;
  return <div className="rgrid tsearchres"><Panel span={4} title={title} meta={read}>
    <div className="askbox">
      <p className="askyou">“{q}”</p>
      {ask.error && <p className="warnline">{ask.error}</p>}
      {ask.noContact && <p className="hint">I couldn’t tell which contact you mean. Put their name in the question, like “What medications is Maria taking?” <button className="btn sm" onClick={onWords}>Search the words instead</button></p>}
      {ask.choices && <><p>Which one do you mean?</p><div className="askpick">{ask.choices.map(c => <button key={c.id} className="btn sm" onClick={() => onPick(c.id)}>
        <b>{c.name}</b>{c.where && <span className="muted"> · {c.where}</span>}{who === 'all' && <span className="muted"> · {name(c.agentId)}</span>}{c.tag && <span className="muted"> · {c.tag}</span>}</button>)}</div></>}
      {ask.noSources && <p className="hint">No presentation or call transcripts with {ask.contact?.name} yet, and no notes to read.</p>}
      {ask.answer && <>
        <p className={`askans${ask.answer.found ? '' : ' muted'}`}>{ask.answer.answer}</p>
        {ask.answer.quotes.map((x, i) => { const s = src.get(x.source); return <blockquote key={i} className="askquote">
          <span>“{x.quote}”</span>
          <cite>{x.who ? `${x.who}, ` : ''}{s ? `${s.kind === 'pres' ? 'presentation' : s.kind === 'call' ? 'phone call' : 'notes'}${s.at ? ` ${dfmt.format(s.at)}` : ''}` : ''}
            {s?.doc && <> · <a href={s.doc} target="_blank" rel="noreferrer">Open the transcript</a></>}</cite></blockquote>; })}
        <p className="hint">Answered by Claude from the transcripts. Meet can mishear names and medications, so check the quote. <button className="btn sm" onClick={onWords}>Search the words instead</button></p>
      </>}
    </div>
  </Panel></div>;
}
