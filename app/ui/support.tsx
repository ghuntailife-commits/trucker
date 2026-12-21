'use client';
// Support & ideas (George, 2026-12-19): the "Help & ideas" button in the top bar. Anyone sends a problem or an
// idea; George sees every ticket, answers, and marks it New / Being worked on / Resolved / Not doing. The sender
// sees the status and his answers, with a count on the button when something changed.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { db } from '../../src/live/supabase';
import { Dialog } from './shared';
import { textPicture } from './quo';
import { STATUS_LABEL, KIND_LABEL, unreadCount, type Ticket, type TicketKind, type TicketStatus } from '../../src/support/tickets';

const SEEN_KEY = 'dispatch-support-seen';
async function call(method: 'GET' | 'POST', body?: unknown) {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/support', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Support failed (${r.status})`);
  return j;
}
const readSeen = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; } };

export function useSupport(on: boolean) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [admin, setAdmin] = useState(false);
  const [me, setMe] = useState('');
  const [seen, setSeen] = useState<Record<string, number>>({});
  const load = useCallback(async () => {
    try { const j = await call('GET'); setTickets(j.tickets ?? []); setAdmin(!!j.admin); setMe(j.me ?? ''); } catch { /* try again next time */ }
  }, []);
  useEffect(() => { setSeen(readSeen()); }, []);
  useEffect(() => {
    if (!on) return;
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 90_000);
    return () => clearInterval(t);
  }, [on, load]);
  const markSeen = useCallback((id: string) => setSeen(s => { const n = { ...s, [id]: Date.now() }; try { localStorage.setItem(SEEN_KEY, JSON.stringify(n)); } catch {} return n; }), []);
  const unread = useMemo(() => (me ? unreadCount(tickets, { id: me, admin }, seen) : 0), [tickets, me, admin, seen]);
  const put = (t: Ticket) => setTickets(l => [t, ...l.filter(x => x.id !== t.id)]);
  return { tickets, admin, me, unread, seen, markSeen, load, put };
}
export type SupportState = ReturnType<typeof useSupport>;

export function SupportButton({ s, onOpen }: { s: SupportState; onOpen: () => void }) {
  // a big navy question mark so everyone can find it (George, 2026-12-20)
  return <button className="supbtn" onClick={onOpen} aria-label="Help and ideas" title={s.admin ? 'Help & ideas: problems and ideas from the team' : 'Help & ideas: report a problem or send an idea'}>
    <span aria-hidden="true">?</span>{s.unread > 0 && <b className="supcount">{s.unread}</b>}
  </button>;
}

const when = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Pics({ pics }: { pics?: string[] }) {
  if (!pics?.length) return null;
  return <div className="suppics">{pics.map((p, i) => <a key={i} href={p} target="_blank" rel="noreferrer"><img src={p} alt={`Picture ${i + 1}`} /></a>)}</div>;
}

function usePicPaste() {
  const [pics, setPics] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const add = async (files: FileList | File[] | null) => {
    for (const f of Array.from(files ?? [])) {
      if (!f.type.startsWith('image/')) continue;
      try { const d = await textPicture(f); setPics(p => [...p, d].slice(-3)); setErr(''); } catch (e) { setErr((e as Error).message); }
    }
  };
  const onPaste = (e: React.ClipboardEvent) => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); void add(f); } };
  return { pics, setPics, err, add, onPaste };
}

export function SupportDialog({ s, onClose, where }: { s: SupportState; onClose: () => void; where: string }) {
  const [open, setOpen] = useState<string | 'new' | 'ask' | null>(s.admin ? null : 'ask');
  const [pre, setPre] = useState<{ title: string; text: string } | null>(null);
  const [show, setShow] = useState<'open' | 'all' | 'done'>('open');
  const [kindF, setKindF] = useState<'' | TicketKind>('');
  useEffect(() => { void s.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = s.tickets.filter(t => (show === 'all' || (show === 'open' ? t.status === 'new' || t.status === 'working' : t.status === 'resolved' || t.status === 'notdoing')) && (!kindF || t.kind === kindF));
  const cur = open && open !== 'new' && open !== 'ask' ? s.tickets.find(t => t.id === open) : undefined;
  useEffect(() => { if (cur) s.markSeen(cur.id); }, [cur?.id, cur?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const isUnread = (t: Ticket) => unreadCount([t], { id: s.me, admin: s.admin }, s.seen) > 0;

  return <Dialog title={s.admin ? 'Support & ideas from the team' : 'Help & ideas'} onClose={onClose} wide="x">
    <div className="suplayout">
      <div className="suplist">
        <button className={`supask ${open === 'ask' ? 'on' : ''}`} onClick={() => setOpen('ask')}><span aria-hidden>?</span>Ask about Dispatch<small>How do I…? Instant answers</small></button>
        <button className="btn primary sm" onClick={() => { setPre(null); setOpen('new'); }}>+ New problem or idea</button>
        <div className="supfilters">
          {(['open', 'done', 'all'] as const).map(k => <button key={k} className={`supchip ${show === k ? 'on' : ''}`} onClick={() => setShow(k)}>{k === 'open' ? 'Open' : k === 'done' ? 'Closed' : 'All'}</button>)}
          <select value={kindF} onChange={e => setKindF(e.target.value as '' | TicketKind)} aria-label="Problems or ideas">
            <option value="">Problems and ideas</option><option value="problem">Problems</option><option value="idea">Ideas</option>
          </select>
        </div>
        {!list.length && <p className="muted">{s.tickets.length ? 'Nothing here.' : s.admin ? 'No tickets yet.' : 'You haven’t sent anything yet.'}</p>}
        {list.map(t => <button key={t.id} className={`supitem ${open === t.id ? 'on' : ''} ${isUnread(t) ? 'unread' : ''}`} onClick={() => setOpen(t.id)}>
          <span className={`supst st-${t.status}`}>{STATUS_LABEL[t.status]}</span>
          <span className="supt">{t.title}</span>
          <span className="supm">{KIND_LABEL[t.kind]}{s.admin ? ` · ${t.byName}` : ''} · {when(t.updatedAt)}{t.notes.length ? ` · ${t.notes.length} repl${t.notes.length === 1 ? 'y' : 'ies'}` : ''}</span>
        </button>)}
      </div>
      <div className="supdetail">
        {open === 'ask' ? <AskHelp where={where} onTicket={p => { setPre(p); setOpen('new'); }} />
          : open === 'new' ? <NewTicket key={pre?.title ?? ''} pre={pre} where={where} onSaved={t => { s.put(t); s.markSeen(t.id); setShow('open'); setOpen(t.id); }} />
          : cur ? <TicketView key={cur.id} t={cur} admin={s.admin} me={s.me} onSaved={s.put} />
          : <p className="muted">{s.admin ? 'Pick a ticket to read it, answer, and mark it Being worked on or Resolved.' : 'Pick one to see where it stands.'}</p>}
      </div>
    </div>
  </Dialog>;
}

function NewTicket({ where, onSaved, pre }: { where: string; onSaved: (t: Ticket) => void; pre?: { title: string; text: string } | null }) {
  const [kind, setKind] = useState<TicketKind>('problem');
  const [title, setTitle] = useState(pre?.title ?? '');
  const [text, setText] = useState(pre?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const p = usePicPaste();
  const send = async () => {
    setBusy(true); setErr('');
    try { const j = await call('POST', { action: 'new', kind, title, text, pics: p.pics, where }); onSaved(j.ticket); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <div className="supnew" onPaste={p.onPaste}>
    <div className="supkind">
      <button className={`supchip ${kind === 'problem' ? 'on' : ''}`} onClick={() => setKind('problem')}>Something&rsquo;s wrong</button>
      <button className={`supchip ${kind === 'idea' ? 'on' : ''}`} onClick={() => setKind('idea')}>I have an idea</button>
    </div>
    <label>{kind === 'problem' ? 'What went wrong, in a few words' : 'Your idea, in a few words'}
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={140} placeholder={kind === 'problem' ? 'e.g. Calls drop after 10 seconds' : 'e.g. Show birthdays on Home'} autoFocus /></label>
    <label>{kind === 'problem' ? 'What happened? What did you click, and what did you expect?' : 'Tell us more (optional)'}
      <textarea rows={6} value={text} onChange={e => setText(e.target.value)} /></label>
    <div className="supattach">
      <label className="btn sm">Add a screenshot<input type="file" accept="image/*" multiple hidden onChange={e => { void p.add(e.target.files); e.target.value = ''; }} /></label>
      <span className="muted">or paste one here (up to 3)</span>
    </div>
    {p.pics.length > 0 && <div className="suppics">{p.pics.map((x, i) => <span key={i} className="suppic"><img src={x} alt="" /><button className="linkish" onClick={() => p.setPics(l => l.filter((_, j) => j !== i))}>Remove</button></span>)}</div>}
    {(err || p.err) && <p className="err">{err || p.err}</p>}
    <div className="bar"><button className="btn primary" disabled={busy || (!title.trim() && !text.trim())} onClick={send}>{busy ? 'Sending…' : 'Send to George'}</button></div>
  </div>;
}

function TicketView({ t, admin, me, onSaved }: { t: Ticket; admin: boolean; me: string; onSaved: (t: Ticket) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const p = usePicPaste();
  const post = async (status?: TicketStatus) => {
    setBusy(true); setErr('');
    try { const j = await call('POST', { action: 'note', id: t.id, text, status, pics: p.pics }); onSaved(j.ticket); setText(''); p.setPics([]); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const mine = t.by === me;
  return <div className="supview" onPaste={p.onPaste}>
    <div className="suphead">
      <span className={`supst st-${t.status}`}>{STATUS_LABEL[t.status]}</span>
      <h3>{t.title}</h3>
      <div className="muted">{KIND_LABEL[t.kind]} from {mine ? 'you' : t.byName} · {when(t.at)}{t.where ? ` · on ${t.where}` : ''}{t.version ? ` · build ${t.version}` : ''}</div>
    </div>
    {t.text && <p className="suptext">{t.text}</p>}
    <Pics pics={t.pics} />
    <div className="supnotes">
      {t.notes.map((n, i) => <div key={i} className={`supnote ${n.by === me ? 'me' : ''}`}>
        <div className="muted">{n.by === me ? 'You' : n.name} · {when(n.at)}{n.status ? <> · marked <b>{STATUS_LABEL[n.status]}</b></> : null}</div>
        {n.text && <p>{n.text}</p>}
        <Pics pics={n.pics} />
      </div>)}
    </div>
    {(admin || mine) && <div className="supreply">
      <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={admin ? (mine ? 'Add a note' : `Answer ${t.byName.split(' ')[0]}`) : 'Add more, or say if it’s still happening'} />
      {p.pics.length > 0 && <div className="suppics">{p.pics.map((x, i) => <span key={i} className="suppic"><img src={x} alt="" /></span>)}</div>}
      {(err || p.err) && <p className="err">{err || p.err}</p>}
      <div className="supacts">
        <label className="linkish">Screenshot<input type="file" accept="image/*" multiple hidden onChange={e => { void p.add(e.target.files); e.target.value = ''; }} /></label>
        {admin && (['working', 'resolved', 'notdoing', 'new'] as TicketStatus[]).filter(k => k !== t.status).map(k =>
          <button key={k} className="btn sm" disabled={busy} onClick={() => post(k)} title={text.trim() ? 'Sends your answer too' : undefined}>Mark {STATUS_LABEL[k]}</button>)}
        <button className="btn primary sm" disabled={busy || (!text.trim() && !p.pics.length)} onClick={() => post()}>{busy ? 'Sending…' : admin ? 'Send answer' : 'Send'}</button>
      </div>
    </div>}
  </div>;
}

/** Ask about Dispatch (George, 2026-12-20): instant how-to answers from the Dispatch guide; anything it can't answer
 *  becomes a ticket in one tap, with the question already filled in. */
function AskHelp({ where, onTicket }: { where: string; onTicket: (p: { title: string; text: string }) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<{ q: string; a: string; found: boolean }[]>([]);
  const ask = async (text = q) => {
    const t = text.trim(); if (!t || busy) return;
    setBusy(true); setQ('');
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/support/ask', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ q: t, page: where, history: log.slice(-3).map(x => ({ q: x.q, a: x.a })) }) });
      const j = await r.json().catch(() => ({}));
      setLog(l => [...l, { q: t, a: j.answer ?? j.error ?? 'No answer came back.', found: !!j.found }]);
    } catch { setLog(l => [...l, { q: t, a: 'Help is busy right now. Try again, or send a ticket.', found: false }]); }
    finally { setBusy(false); }
  };
  const ticket = (x: { q: string; a: string }) => onTicket({ title: x.q.slice(0, 140), text: `${x.q}\n\n(Help said: ${x.a})` });
  const STARTERS = ['How do I set up appointment reminder texts?', 'How do I make a dialing list of just one state?', 'Callers can\'t hear me. What do I check?', 'How do I send contacts back to the library?'];
  return <div className="supaskpane">
    <h3>Ask about Dispatch</h3>
    <p className="muted">Ask how to do anything in Dispatch. If it&apos;s a problem the answer doesn&apos;t fix, send it to George as a ticket in one tap.</p>
    {!log.length && <div className="supstarters">{STARTERS.map(t => <button key={t} className="supchip" disabled={busy} onClick={() => void ask(t)}>{t}</button>)}</div>}
    <div className="supaskl">{log.map((x, i) => <div key={i} className="supqa">
      <div className="supq">{x.q}</div>
      <div className="supa">{x.a.split('\n').map((l, j) => <p key={j}>{l}</p>)}
        <div className="supaacts">{x.found && <span className="muted">Did that help?</span>}
          <button className="btn sm" onClick={() => ticket(x)}>{x.found ? 'No, send it to George' : 'Send it to George as a ticket'}</button></div></div>
    </div>)}
      {busy && <div className="supa muted">Looking that up…</div>}</div>
    <div className="supaskbar"><input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void ask(); }} placeholder="e.g. How do I move a contact to another agent?" autoFocus />
      <button className="btn primary" disabled={busy || !q.trim()} onClick={() => void ask()}>Ask</button></div>
  </div>;
}
