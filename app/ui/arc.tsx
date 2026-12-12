'use client';
// Ask ARC (George, 2026-12-12): the team's underwriting bot inside Dispatch. Answers come from ARC's sources (the
// ARCbot notebook: underwriting guides, trial list, policy and agent guidelines, bonus and commission reports) with the
// source named under each answer; sales and rebuttal questions also use the team's coaching cards.
// George updates the sources from the notebook: Dispatch opened with ?arcImport=1 from the notebook page receives them.
import { Fragment, useEffect, useRef, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';

type Src = { n: number; title: string; text: string };
type Msg = { from: 'me' | 'arc' | 'note'; text: string; sources?: Src[] };
const STARTERS = [
  'Is an application trialed if they take insulin?',
  'Which questionnaire do I need for high blood pressure?',
  'Height and weight limits for a 5’9” man?',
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
    return r.ok ? j : { ...j, error: j.error ?? `ARC could not be reached (${r.status})` };
  } catch (e) { return { error: (e as Error).message } as T & { error?: string }; }
}

/** **bold**, bullets and [n] citations, nothing else. */
function Answer({ text, sources, onCite }: { text: string; sources?: Src[]; onCite: (s: Src) => void }) {
  const cite = (s: string, k: string) => s.split(/(\[\d+(?:\s*,\s*\d+)*\]|\*\*[^*]+\*\*)/g).map((p, i) => {
    const m = p.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
    if (m) return <Fragment key={k + i}>{m[1].split(',').map(x => parseInt(x, 10)).map(n => { const src = sources?.find(z => z.n === n);
      return src ? <button key={n} className="arccite" title={src.title} onClick={() => onCite(src)}>{n}</button> : null; })}</Fragment>;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <b key={k + i}>{p.slice(2, -2)}</b>;
    return <Fragment key={k + i}>{p}</Fragment>;
  });
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = (k: number) => { if (list.length) out.push(<ul key={`u${k}`}>{list.map((l, i) => <li key={i}>{cite(l, `l${k}-${i}-`)}</li>)}</ul>); list = []; };
  lines.forEach((l, i) => {
    const b = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (b) { list.push(b[1]); return; }
    flush(i);
    const h = l.match(/^#+\s*(.*)$/);
    if (l.trim()) out.push(<p key={i}>{h ? <b>{h[1]}</b> : cite(l, `p${i}-`)}</p>);
  });
  flush(lines.length);
  return <div className="arcans">{out}</div>;
}

export function ArcPage({ admin }: { admin: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Src | null>(null);
  const [meta, setMeta] = useState<{ count: number; updatedAt: number } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
  useEffect(() => { if (LIVE) void call<{ meta: { count: number; updatedAt: number } | null }>('GET', '/api/arc/kb').then(r => setMeta(r.meta ?? null)); }, []);
  const add = (...m: Msg[]) => setMsgs(x => [...x, ...m]);
  const history = () => { const out: { q: string; a: string }[] = []; for (let i = 0; i < msgs.length - 1; i++) if (msgs[i].from === 'me' && msgs[i + 1].from === 'arc') out.push({ q: msgs[i].text, a: msgs[i + 1].text }); return out.slice(-4); };

  const send = async (text = q) => {
    const t = text.trim(); if (!t || busy) return;
    setQ(''); add({ from: 'me', text: t });
    if (!LIVE) { add({ from: 'arc', text: '**Demo.** In the live app ARC answers here from the ARCbot sources, with the source under each answer [1].', sources: [{ n: 1, title: 'Example source', text: 'The passage the answer came from shows here.' }] }); return; }
    setBusy(true);
    const r = await call<{ answer?: string; sources?: Src[] }>('POST', '/api/arc/ask', { q: t, history: history() });
    setBusy(false);
    add(r.error || !r.answer ? { from: 'note', text: r.error ?? 'No answer came back. Try again.' } : { from: 'arc', text: r.answer, sources: r.sources });
  };

  return <div className="cchat arc">
    <aside className="cchatside">
      <div className="cheye">Try asking</div>
      {STARTERS.map(s => <button key={s} className="cchatpick" disabled={busy} onClick={() => void send(s)}>{s}</button>)}
      <p className="muted small">{meta ? `${meta.count} sources from the ARCbot notebook, updated ${new Date(meta.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : LIVE ? 'Loading sources…' : ''}
        {' '}Always double-check anything you put on an application.</p>
      {admin && LIVE && <ArcImport onDone={m => setMeta(m)} />}
    </aside>
    <main className="cchatmain">
      <div className="cchatlog" aria-live="polite">
        {!msgs.length && <div className="cchatempty"><h3>Ask ARC</h3><p className="muted">Underwriting, trial or decline, questionnaires, height and weight, policy rules, commissions and bonuses, rebuttals. Ask it like you&rsquo;d ask a manager. Each answer shows the guide it came from.</p></div>}
        {msgs.map((m, i) => <div key={i} className={`cmsg ${m.from === 'arc' ? 'coach' : m.from}`}>
          {m.from === 'arc' ? <Answer text={m.text} sources={m.sources} onCite={setOpen} /> : <p>{m.text}</p>}
          {!!m.sources?.length && <div className="arcsrcs">{m.sources.map(s => <button key={s.n} className="arcsrc" onClick={() => setOpen(s)}><b>{s.n}</b> {s.title}</button>)}</div>}
        </div>)}
        {busy && <div className="cmsg coach"><p className="muted">Looking through the guides…</p></div>}
        <div ref={end} />
      </div>
      {open && <div className="arcpass"><div className="arcpasshead"><b>{open.n}. {open.title}</b><button className="linkish" onClick={() => setOpen(null)}>Close</button></div><p>{open.text}{open.text.length >= 1200 ? '…' : ''}</p></div>}
      <form className="cchatform" onSubmit={e => { e.preventDefault(); void send(); }}>
        <label htmlFor="arcq" className="sr">Ask ARC</label>
        <input id="arcq" className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Client had a stroke 3 years ago, takes Plavix. Trialed?" autoComplete="off" />
        <button className="btn primary" disabled={busy || !q.trim()}>Ask</button>
        {msgs.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => { setMsgs([]); setOpen(null); }}>New chat</button>}
      </form>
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
        setSt(r.error ?? `Done: ${got} sources saved. Agents can ask ARC now.`); reply(r.error ? { type: 'arc-error', error: r.error } : { type: 'arc-ack', step: 'end', count: got });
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
