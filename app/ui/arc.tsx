'use client';
// Ask ARC (George, 2026-12-12): the team's underwriting bot inside Dispatch. Answers come from ARC's sources (the
// ARCbot notebook: underwriting guides, trial list, policy and agent guidelines, bonus and commission reports) with the
// source named under each answer; sales and rebuttal questions also use the team's coaching cards.
// George updates the sources from the notebook: Dispatch opened with ?arcImport=1 from the notebook page receives them.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import type { Contact } from '../../src/rules/types';
import { smartSearch, contactFields } from '../../src/search/smart';
import { contactForClaude } from '../../src/brief/text';
import type { ArcAsk } from '../../src/arc/asks';
import { answerParts } from '../../src/arc/kb';
import { TZ } from './shared';
import { ObjectionsPick } from './objections';

/** The bot's name in the app (George picks it; one place to change). */
export const BOT = 'Spotter';

type Src = { n: number; title: string; text: string };
type Msg = { from: 'me' | 'arc' | 'note'; text: string; sources?: Src[]; asked?: boolean };
const STARTERS = [
  'Is an application trialed if they take insulin?',
  'Which questionnaire do I need for high blood pressure?',
  '5’9 245 lb man, age 52: approve, trial or decline?',
  'Best rebuttal for “I need to think about it”?',
  'How do chargebacks hit my ledger?',
  'What does the Cancer Detection Rider pay?',
];
const NOTEBOOK = 'https://notebook.google.com';

async function token() { const { data } = await db().auth.getSession(); return data.session?.access_token ?? ''; }
async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T & { error?: string }> {
  const t = await token();
  if (!t) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' } as T & { error?: string };
  try {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error ?? `${BOT} could not be reached (${r.status})` };
  } catch (e) { return { error: (e as Error).message } as T & { error?: string }; }
}

/** **bold**, bullets and [n] citations, nothing else. */
function Answer({ text, sources, onCite }: { text: string; sources?: Src[]; onCite: (s: Src) => void }) {
  const cite = (s: string, k: string) => s.split(/(\[\d+(?:\s*,\s*\d+)*\]|\*\*[^*]+\*\*)/g).map((p, i) => {
    const m = p.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
    if (m) return <Fragment key={k + i}>{m[1].split(',').map(x => parseInt(x, 10)).map(n => { const src = sources?.find(z => z.n === n);
      return src ? <sup key={n}><a href="#" className="arccite" title={src.title} onClick={e => { e.preventDefault(); onCite(src); }}>{n}</a></sup> : null; })}</Fragment>;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <b key={k + i}>{p.slice(2, -2)}</b>;
    return <Fragment key={k + i}>{p}</Fragment>;
  });
  const block = (txt: string, pre: string) => {
    const lines = txt.split('\n');
    const out: React.ReactNode[] = [];
    let list: string[] = [];
    const flush = (k: number) => { if (list.length) out.push(<ul key={`${pre}u${k}`}>{list.map((l, i) => <li key={i}>{cite(l, `${pre}l${k}-${i}-`)}</li>)}</ul>); list = []; };
    lines.forEach((l, i) => {
      const b = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
      if (b) { list.push(b[1]); return; }
      flush(i);
      const h = l.match(/^#+\s*(.*)$/);
      if (l.trim()) out.push(<p key={pre + i} className={i === 0 && pre === 'm' ? 'arclead' : /^ask the client:?\s*$/i.test(l.trim()) ? 'arcaskc' : undefined}>{h ? <b>{h[1]}</b> : cite(l, `${pre}p${i}-`)}</p>);
    });
    flush(lines.length);
    return out;
  };
  const { verdict, main, more } = answerParts(text);
  return <div className="arcans">
    {verdict && <span className={`arcverdict v-${verdict.split(' ')[0].toLowerCase()}`}>{verdict}</span>}
    {block(main, 'm')}
    {more && <details className="arcmore"><summary>More detail</summary>{block(more, 'x')}</details>}
  </div>;
}

export function ArcPage({ admin, agent, contacts, now, about, onAbout, start, onStarted }: { admin: boolean; agent: string; contacts: Contact[]; now: number; about: string | null; onAbout: (id: string | null) => void;
  start?: string | null; onStarted?: () => void }) {
  const client = about ? contacts.find(c => c.id === about) ?? null : null;
  const [pick, setPick] = useState('');
  const hits = useMemo(() => (pick.trim() ? smartSearch(contacts, pick, contactFields, 6).hits : []), [contacts, pick]);
  const [asks, setAsks] = useState<ArcAsk[]>([]);
  const loadAsks = () => { if (LIVE) void call<{ asks?: ArcAsk[] }>('GET', '/api/arc/asks').then(r => setAsks(r.asks ?? [])); };
  useEffect(loadAsks, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Src | null>(null);
  const [meta, setMeta] = useState<{ count: number; updatedAt: number } | null>(null);
  const [tab, setTab] = useState<'ask' | 'obj'>('ask');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
  useEffect(() => { if (LIVE) void call<{ meta: { count: number; updatedAt: number } | null }>('GET', '/api/arc/kb').then(r => setMeta(r.meta ?? null)); }, []);
  const add = (...m: Msg[]) => setMsgs(x => [...x, ...m]);
  const history = () => { const out: { q: string; a: string }[] = []; for (let i = 0; i < msgs.length - 1; i++) if (msgs[i].from === 'me' && msgs[i + 1].from === 'arc') out.push({ q: msgs[i].text, a: msgs[i + 1].text }); return out.slice(-4); };

  const send = async (text = q) => {
    const t = text.trim(); if (!t || busy) return;
    setQ(''); add({ from: 'me', text: t });
    if (!LIVE) { add({ from: 'arc', text: `VERDICT: Trial\nInsulin is an automatic trial [1].\n- Insulin-dependent diabetes is on the automatic trial list [1].\n- Don't pick up money; upload the eApp as a trial [2].\nAsk the client:\n- Any stroke, heart disease or kidney problems?\nMORE\nType 2 with 1,500 mg+ of diabetes medication, or diagnosed within 6 months, is also a trial [1].`,
      sources: [{ n: 1, title: 'Life Insurance Underwriting: Automatic Trial List', text: 'Demo passage.' }, { n: 2, title: 'CWA Collection Guidelines', text: 'Demo passage.' }] }); return; }
    setBusy(true);
    const r = await call<{ answer?: string; sources?: Src[]; asked?: string }>('POST', '/api/arc/ask', { q: t, history: history(),
      ...(client ? { about: { agent, contactId: client.id, text: contactForClaude(client, now, TZ) } } : {}) });
    setBusy(false);
    add(r.error || !r.answer ? { from: 'note', text: r.error ?? 'No answer came back. Try again.' } : { from: 'arc', text: r.answer, sources: r.sources, asked: !!r.asked });
    if (r.asked) loadAsks();
  };

  // a question handed over from the Objections button
  useEffect(() => { if (start) { onStarted?.(); void send(start); } }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="cchat arc">
    <aside className="cchatside">
      <div className="cheye">Try asking</div>
      {STARTERS.map(s => <button key={s} className="cchatpick" disabled={busy} onClick={() => void send(s)}>{s}</button>)}
      <p className="muted small">{meta ? `${meta.count} sources from the ARCbot notebook, updated ${new Date(meta.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : LIVE ? 'Loading sources…' : ''}
        {' '}Always double-check anything you put on an application.</p>
      {admin && LIVE && <ArcImport onDone={m => setMeta(m)} />}
      {admin && <Teach />}
      <Asks asks={asks} admin={admin} onChange={loadAsks} />
    </aside>
    <main className="cchatmain">
      <div className="arctabs"><span className="seg mini" role="tablist">
        <button role="tab" aria-selected={tab === 'ask'} className={tab === 'ask' ? 'on' : ''} onClick={() => setTab('ask')}>Ask</button>
        <button role="tab" aria-selected={tab === 'obj'} className={tab === 'obj' ? 'on' : ''} onClick={() => setTab('obj')}>Objections</button></span>
      </div>
      {tab === 'obj' ? <ObjectionsPick onAsk={t => { setTab('ask'); void send(t); }} /> : <>
      <div className="arcabout">
        {client ? <><span>About <b>{client.first} {client.last}</b>{client.state ? ` · ${client.state}` : ''}: {BOT} reads their notes, what they said on calls and their presentations.</span>
          <button className="linkish" onClick={() => onAbout(null)}>Not about a client</button></>
          : <span className="arcpick"><input className="input" placeholder="About a client? Type a name or phone (optional)" value={pick} onChange={e => setPick(e.target.value)} />
            {hits.length > 0 && <span className="archits">{hits.map(c => <button key={c.id} onClick={() => { onAbout(c.id); setPick(''); }}><b>{c.first} {c.last}</b> <span className="muted">{[c.city, c.state].filter(Boolean).join(', ')}</span></button>)}</span>}</span>}
      </div>
      <div className="cchatlog" aria-live="polite">
        {!msgs.length && <div className="cchatempty"><h3>Ask {BOT}</h3><p className="muted">Underwriting, trial or decline, questionnaires, height and weight, policy rules, commissions and bonuses, rebuttals. Ask it like you&rsquo;d ask a manager, or type a build like &ldquo;5&rsquo;9 245 male 52&rdquo;. Pick a client above and {BOT} already knows what they told you. Each answer shows the guide it came from; anything the guides don&rsquo;t cover goes to George.</p></div>}
        {msgs.map((m, i) => <div key={i} className={`cmsg ${m.from === 'arc' ? 'coach' : m.from}`}>
          {m.from === 'arc' ? <Answer text={m.text} sources={m.sources} onCite={setOpen} /> : <p>{m.text}</p>}
          {m.asked && <p className="muted small">The guides don&rsquo;t cover this, so it went to George. His answer will show under &ldquo;Your questions to George&rdquo; and {BOT} will know it from then on.</p>}
          {!!m.sources?.length && <div className="arcsrcs">Sources: {m.sources.map((s, i) => <Fragment key={s.n}>{i > 0 && ' · '}<a href="#" onClick={e => { e.preventDefault(); setOpen(s); }}>{s.n}. {s.title}</a></Fragment>)}</div>}
        </div>)}
        {busy && <div className="cmsg coach"><p className="muted">Looking through the guides…</p></div>}
        <div ref={end} />
      </div>
      {open && <div className="arcpass"><div className="arcpasshead"><b>{open.n}. {open.title}</b><button className="linkish" onClick={() => setOpen(null)}>Close</button></div><p>{open.text}{open.text.length >= 1200 ? '…' : ''}</p></div>}
      <form className="cchatform" onSubmit={e => { e.preventDefault(); void send(); }}>
        <label htmlFor="arcq" className="sr">Ask {BOT}</label>
        <input id="arcq" className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={client ? `e.g. Will ${client.first} be trialed? What questionnaires do I need?` : 'e.g. Client had a stroke 3 years ago, takes Plavix. Trialed?'} autoComplete="off" />
        <button className="btn primary" disabled={busy || !q.trim()}>Ask</button>
        {msgs.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => { setMsgs([]); setOpen(null); }}>New chat</button>}
      </form>
      </>}
    </main>
  </div>;
}

/** Admin: receives the sources from the ARCbot notebook page, which opened this page with ?arcImport=1. */
function ArcImport({ onDone }: { onDone: (m: { count: number; updatedAt: number }) => void }) {
  const [st, setSt] = useState('');
  useEffect(() => {
    if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).has('arcImport')) return;
    let got = 0;
    const on = async (e: MessageEvent) => {
      if (e.origin !== NOTEBOOK || !e.data || typeof e.data !== 'object') return;
      const d = e.data as { type?: string; docs?: { title: string; text: string; guide?: string }[]; from?: number; total?: number };
      const reply = (m: unknown) => (e.source as Window | null)?.postMessage(m, NOTEBOOK);
      if (d.type === 'arc-begin') { setSt('Receiving sources…'); const r = await call('POST', '/api/arc/kb', { action: 'begin' }); reply(r.error ? { type: 'arc-error', error: r.error } : { type: 'arc-ack', step: 'begin' }); if (r.error) setSt(r.error); return; }
      if (d.type === 'arc-docs') {
        const r = await call<{ added?: number }>('POST', '/api/arc/kb', { action: 'add', docs: d.docs, from: d.from });
        if (r.error) { setSt(r.error); reply({ type: 'arc-error', error: r.error }); return; }
        got += r.added ?? 0; setSt(`Saved ${got} of ${d.total ?? '?'} sources…`); reply({ type: 'arc-ack', step: 'docs', from: d.from }); return;
      }
      if (d.type === 'arc-end') {
        const r = await call('POST', '/api/arc/kb', { action: 'end', count: got });
        setSt(r.error ?? `Done: ${got} sources saved. Agents can ask ${BOT} now.`); reply(r.error ? { type: 'arc-error', error: r.error } : { type: 'arc-ack', step: 'end', count: got });
        if (!r.error) onDone({ count: got, updatedAt: Date.now() });
      }
    };
    window.addEventListener('message', on);
    window.opener?.postMessage({ type: 'arc-ready' }, NOTEBOOK);
    setSt('Waiting for the notebook to send its sources…');
    return () => window.removeEventListener('message', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return st ? <p className="preview small">{st}</p> : null;
}

/** Questions the guides didn't cover. Agents see theirs with George's answer; George answers them here. */
function Asks({ asks, admin, onChange }: { asks: ArcAsk[]; admin: boolean; onChange: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const open = asks.filter(a => !a.answer), done = asks.filter(a => a.answer).slice(0, 10);
  if (!asks.length) return null;
  const save = async (a: ArcAsk, dismiss = false) => {
    setBusy(a.id);
    const r = await call('POST', '/api/arc/asks', dismiss ? { id: a.id, dismiss: true } : { id: a.id, answer: draft[a.id] ?? '' });
    setBusy(''); if (!r.error) onChange();
  };
  return <div className="arcasks">
    {admin ? <>
      <div className="cheye">Questions for you{open.length ? ` (${open.length})` : ''}</div>
      {!open.length && <p className="muted small">None waiting.</p>}
      {open.map(a => <div key={a.id} className="arcask">
        <p><b>{a.agent}</b> <span className="muted small">{new Date(a.at).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })}</span><br />{a.q}</p>
        <textarea rows={3} className="input" placeholder={`Your answer. ${BOT} will use it from now on.`} value={draft[a.id] ?? ''} onChange={e => setDraft({ ...draft, [a.id]: e.target.value })} />
        <span className="bar"><button className="btn primary" disabled={busy === a.id || !(draft[a.id] ?? '').trim()} onClick={() => void save(a)}>Answer</button>
          <button className="linkish" disabled={busy === a.id} onClick={() => void save(a, true)}>No answer needed</button></span>
      </div>)}
    </> : <>
      <div className="cheye">Your questions to George</div>
      {asks.slice(0, 10).map(a => <div key={a.id} className="arcask"><p>{a.q}</p>{a.answer ? <p><b>George:</b> {a.answer}</p> : <p className="muted small">Waiting for George.</p>}</div>)}
    </>}
    {admin && done.length > 0 && <details><summary className="muted small">Answered ({done.length})</summary>{done.map(a => <div key={a.id} className="arcask"><p>{a.q}</p><p><b>You:</b> {a.answer}</p></div>)}</details>}
  </div>;
}

/** Admin: "Add to Spotter": paste a script, notes or a transcript; Spotter uses it from then on, credited. */
function Teach() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', from: '', text: '' });
  const [items, setItems] = useState<{ id: string; title: string; text: string; at: number }[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ items?: typeof items }>('GET', '/api/arc/teach').then(r => setItems(r.items ?? [])); };
  useEffect(load, []);
  const save = async () => {
    if (!LIVE) { setMsg('Demo: in the live app this is saved for Spotter.'); return; }
    setMsg('Saving…');
    const r = await call('POST', '/api/arc/teach', f);
    setMsg(r.error ?? 'Saved. Spotter knows it now.'); if (!r.error) { setF({ title: '', from: '', text: '' }); load(); }
  };
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Add to {BOT} (scripts, rebuttals, notes)</button>
    {open && <div className="arcask">
      <input className="input" placeholder="Title, e.g. Spouse rebuttals" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <input className="input" placeholder="From (credited), e.g. Marshall" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} />
      <textarea className="input" rows={6} placeholder="Paste the script, notes or transcript" value={f.text} onChange={e => setF({ ...f, text: e.target.value })} />
      <span className="bar"><button className="btn primary" disabled={!f.title.trim() || f.text.trim().length < 20} onClick={() => void save()}>Add</button><span className="muted small">{msg}</span></span>
      {items.map(t => <div key={t.id} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{t.title}</span>
        <button className="linkish" onClick={() => { if (window.confirm(`Remove "${t.title}" from ${BOT}?`)) void call('POST', '/api/arc/teach', { remove: t.id }).then(load); }}>Remove</button></div>)}
    </div>}
  </div>;
}
