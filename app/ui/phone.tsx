// The Phone tab (George, 2026-11-28): Messages like a texting app, Missed calls (after hours too) and a Keypad.
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { digits10 } from '../../src/contacts/phones';
import { conversations, missedCalls, recentCalls, prettyPhone, type Convo, type PhoneEvent, type Who } from '../../src/phone/inbox';
import type { PhoneSeen } from '../../src/live/usePhone';
import { TextCost, PicturePick, useCard } from './quo';

export type PhoneTab = 'messages' | 'missed' | 'keypad';

export interface PhoneProps {
  me: AgentSetting; contacts: Contact[]; events: PhoneEvent[]; st: PhoneSeen; save: (fn: (s: PhoneSeen) => PhoneSeen) => void;
  tz: string; now: number;
  /** null when this agent can't text from Dispatch at all */
  textVia: 'dispatch' | 'quo' | null;
  send: (phone: string, body: string, picture: string) => Promise<string | null>;
  call: (phone: string) => void; canCall: boolean; inCall: boolean; tone: (k: string) => void;
  openContact: (id: string) => void;
  tab: PhoneTab; setTab: (t: PhoneTab) => void;
}

/** Who a number belongs to, from the agent's contacts. */
export function useWho(contacts: Contact[]) {
  return useMemo(() => {
    const m = new Map<string, Who>();
    for (const c of contacts) for (const p of [c.backup, c.phone]) { const d = digits10(p ?? ''); if (d.length === 10) m.set(d, { id: c.id, name: `${c.first} ${c.last}`.trim() || prettyPhone(d) }); }
    return (p10: string) => m.get(p10) ?? null;
  }, [contacts]);
}

/** Unread texts and new missed calls, for the menu badge. */
export function phoneBadge(events: PhoneEvent[], st: PhoneSeen, who: (p: string) => Who | null): number {
  const unread = conversations(events, who, st.seen).filter(c => c.unread > 0).length;
  const missed = missedCalls(events, who).filter(m => m.at > st.missedSeen && !st.done.includes(m.id)).length;
  return unread + missed;
}

const initials = (w: Who | null, phone: string) => w ? w.name.split(/\s+/).map(s => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() : '#' + phone.slice(-2);

export function PhonePage(p: PhoneProps) {
  const who = useWho(p.contacts);
  const convos = useMemo(() => conversations(p.events, who, p.st.seen), [p.events, who, p.st.seen]);
  const missed = useMemo(() => missedCalls(p.events, who, p.tz), [p.events, who, p.tz]);
  const unread = convos.filter(c => c.unread > 0).length;
  const newMissed = missed.filter(m => m.at > p.st.missedSeen && !p.st.done.includes(m.id)).length;
  const [open, setOpen] = useState<string | null>(null);
  const goText = (phone: string) => { setOpen(digits10(phone)); p.setTab('messages'); };
  return <div className="page phonepg">
    <div className="phonetabs seg" role="tablist" aria-label="Phone">
      <button role="tab" aria-selected={p.tab === 'messages'} className={p.tab === 'messages' ? 'on' : ''} onClick={() => p.setTab('messages')}>Messages{unread > 0 && <em className="sbadge">{unread}</em>}</button>
      <button role="tab" aria-selected={p.tab === 'missed'} className={p.tab === 'missed' ? 'on' : ''} onClick={() => p.setTab('missed')}>Missed calls{newMissed > 0 && <em className="sbadge red">{newMissed}</em>}</button>
      <button role="tab" aria-selected={p.tab === 'keypad'} className={p.tab === 'keypad' ? 'on' : ''} onClick={() => p.setTab('keypad')}>Keypad</button>
    </div>
    {p.tab === 'messages' && <Messages {...p} convos={convos} who={who} open={open} setOpen={setOpen} />}
    {p.tab === 'missed' && <MissedList {...p} missed={missed} goText={goText} />}
    {p.tab === 'keypad' && <Keypad {...p} who={who} goText={goText} />}
  </div>;
}

// ---------- Messages ----------
function when(at: number, now: number, tz: string) {
  const day = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).format(t);
  if (day(at) === day(now)) return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(at);
  if (day(at) === day(now - 86_400_000)) return 'Yesterday';
  if (now - at < 6 * 86_400_000) return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(at);
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric', year: '2-digit' }).format(at);
}
const dayLabel = (at: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' }).format(at);

function Messages(p: PhoneProps & { convos: Convo[]; who: (p: string) => Who | null; open: string | null; setOpen: (p: string | null) => void }) {
  const [q, setQ] = useState('');
  const [newTo, setNewTo] = useState<string | null>(null);
  const list = p.convos.filter(c => !q || (c.who?.name ?? '').toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q.replace(/\D/g, '')));
  const cur = p.open ? p.convos.find(c => c.phone === p.open) ?? { phone: p.open, who: p.who(p.open), msgs: [], last: null, unread: 0 } : null;
  // opening a conversation marks it read
  useEffect(() => {
    if (!cur || !cur.msgs.length) return;
    const last = cur.msgs[cur.msgs.length - 1].at;
    if ((p.st.seen[cur.phone] ?? 0) < last) p.save(s => ({ ...s, seen: { ...s.seen, [cur.phone]: last } }));
  }, [cur?.phone, cur?.msgs.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const matches = newTo != null && newTo.trim() ? p.contacts.filter(c => `${c.first} ${c.last}`.toLowerCase().includes(newTo.toLowerCase()) || (newTo.replace(/\D/g, '').length >= 3 && digits10(c.phone).includes(newTo.replace(/\D/g, '')))).slice(0, 6) : [];
  return <div className={`msgs ${cur ? 'has' : ''}`}>
    <aside className="mlist">
      <div className="mlhead">
        <input placeholder="Search texts" value={q} onChange={e => setQ(e.target.value)} aria-label="Search texts" />
        <button className="btn sm primary" onClick={() => { setNewTo(''); p.setOpen(null); }} disabled={!p.textVia} title={p.textVia ? 'New text' : 'Texting is not on for you'}>New</button>
      </div>
      {newTo != null && <div className="mnew">
        <input autoFocus placeholder="Name or number" value={newTo} onChange={e => setNewTo(e.target.value)} aria-label="Text who"
          onKeyDown={e => { if (e.key === 'Enter' && digits10(newTo).length === 10) { p.setOpen(digits10(newTo)); setNewTo(null); } if (e.key === 'Escape') setNewTo(null); }} />
        {matches.map(c => <button key={c.id} className="mpick" onClick={() => { p.setOpen(digits10(c.phone || c.backup)); setNewTo(null); }}><b>{c.first} {c.last}</b> <small>{prettyPhone(c.phone || c.backup)}</small></button>)}
        {digits10(newTo).length === 10 && !matches.length && <button className="mpick" onClick={() => { p.setOpen(digits10(newTo)); setNewTo(null); }}>Text {prettyPhone(newTo)}</button>}
      </div>}
      <div className="mitems">
        {!list.length && <p className="hint pad">{p.convos.length ? 'No texts match.' : 'No texts yet. Texts you send and get show up here.'}</p>}
        {list.map(c => <button key={c.phone} className={`mitem ${p.open === c.phone ? 'on' : ''} ${c.unread ? 'unread' : ''}`} onClick={() => p.setOpen(c.phone)}>
          <span className="mav">{initials(c.who, c.phone)}</span>
          <span className="mmid"><b>{c.who?.name ?? prettyPhone(c.phone)}</b><small>{c.last.mine ? 'You: ' : ''}{c.last.text}</small></span>
          <span className="mend"><small>{when(c.last.at, p.now, p.tz)}</small>{c.unread > 0 && <i className="mdot" aria-label={`${c.unread} unread`} />}</span>
        </button>)}
      </div>
    </aside>
    <section className="mthread">
      {!cur ? <div className="mempty"><p>Pick a conversation, or press <b>New</b> to text someone.</p></div>
        : <Thread {...p} c={cur as Convo} onBack={() => p.setOpen(null)} />}
    </section>
  </div>;
}

function Thread(p: PhoneProps & { c: Convo; onBack: () => void }) {
  const { c } = p;
  const [body, setBody] = useState('');
  const [pic, setPic] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const mms = p.textVia === 'dispatch' && !!p.me.twilioMms;
  const card = useCard(p.me.id, mms);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [c.phone, c.msgs.length]);
  useEffect(() => { setBody(''); setPic(''); setErr(''); }, [c.phone]);
  const send = async () => {
    if (busy || (!body.trim() && !pic)) return;
    setBusy(true); setErr('');
    const e = await p.send(c.phone, body.trim(), pic);
    setBusy(false);
    if (e) setErr(e); else { setBody(''); setPic(''); }
  };
  const name = c.who?.name ?? prettyPhone(c.phone);
  return <>
    <header className="mthead">
      <button className="linkish mback" onClick={p.onBack} aria-label="Back to conversations">‹</button>
      <span className="mav">{initials(c.who, c.phone)}</span>
      <span className="mtwho"><b>{name}</b><small>{prettyPhone(c.phone)}</small></span>
      <span className="mtbtns">
        <button className="btn sm" onClick={() => p.call(c.phone)}>Call</button>
        {c.who && <button className="btn sm" onClick={() => p.openContact(c.who!.id)}>Open contact</button>}
      </span>
    </header>
    <div className="mbody" ref={box}>
      {!c.msgs.length && <p className="hint pad">No texts with {name} yet.</p>}
      {c.msgs.map((m, i) => {
        const newDay = i === 0 || dayLabel(c.msgs[i - 1].at, p.tz) !== dayLabel(m.at, p.tz);
        return <div key={m.id} className="mrow">
          {newDay && <div className="mday">{dayLabel(m.at, p.tz)}</div>}
          <div className={`tmsg ${m.mine ? 'me' : 'them'}`} title={`${new Intl.DateTimeFormat('en-US', { timeZone: p.tz, hour: 'numeric', minute: '2-digit' }).format(m.at)} · ${m.via}`}>
            {m.pics?.map((u, k) => <a key={k} className="mpic" href={u} target="_blank" rel="noopener noreferrer" title="Open the picture"><img src={u} alt="Picture" loading="lazy" onError={e => { (e.currentTarget.parentElement as HTMLElement).replaceWith(Object.assign(document.createElement('em'), { textContent: '[a picture]' })); }} /></a>)}
            {m.text && <span>{m.text}</span>}
          </div>
          {m.failed && <small className="mfail">Not delivered</small>}
        </div>;
      })}
    </div>
    {p.textVia ? <div className="mcompose">
      {mms && <PicturePick pic={pic} card={card.img} onPick={setPic} onSaveCard={card.save} />}
      <div className="mcrow">
        <textarea rows={2} placeholder={`Text ${c.who ? c.who.name.split(' ')[0] : 'them'}…`} value={body} onChange={e => setBody(e.target.value)} aria-label="Text message"
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <button className="btn primary" disabled={busy || (!body.trim() && !pic)} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
      </div>
      <div className="qmeta">{pic ? <span className="tcost">{body.length} characters · <b>picture text</b> (about 3¢)</span> : <TextCost text={body} onFix={setBody} />}
        <small className="muted"> · from your {p.textVia === 'dispatch' ? 'Dispatch' : 'Quo'} number · Enter sends, Shift+Enter for a new line</small></div>
      {err && <p className="warnline">{err}</p>}
    </div> : <p className="hint pad">Texting isn&rsquo;t turned on for you. Ask George to turn on Dispatch texting in Settings.</p>}
  </>;
}

// ---------- Missed calls ----------
function MissedList(p: PhoneProps & { missed: ReturnType<typeof missedCalls>; goText: (phone: string) => void }) {
  const [only, setOnly] = useState<'all' | 'after' | 'open'>('open');
  // looking at the list clears the badge (they stay listed until marked done)
  useEffect(() => { const top = p.missed[0]?.at ?? 0; if (top > p.st.missedSeen) p.save(s => ({ ...s, missedSeen: top })); }, [p.missed[0]?.at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const done = new Set(p.st.done);
  const rows = p.missed.filter(m => only === 'all' || (only === 'after' ? m.afterHours : !done.has(m.id)));
  const toggle = (id: string) => p.save(s => ({ ...s, done: done.has(id) ? s.done.filter(x => x !== id) : [...s.done, id].slice(-500) }));
  const fmt = (at: number) => new Intl.DateTimeFormat('en-US', { timeZone: p.tz, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
  return <div className="missed panel">
    <div className="mhead">
      <div className="seg mini" role="group" aria-label="Show">
        <button className={only === 'open' ? 'on' : ''} onClick={() => setOnly('open')}>To call back ({p.missed.filter(m => !done.has(m.id)).length})</button>
        <button className={only === 'after' ? 'on' : ''} onClick={() => setOnly('after')}>After hours ({p.missed.filter(m => m.afterHours).length})</button>
        <button className={only === 'all' ? 'on' : ''} onClick={() => setOnly('all')}>All ({p.missed.length})</button>
      </div>
      <small className="muted">Every call nobody answered, logged even when Dispatch was closed. After hours = before 9 AM, after 9 PM, or Sunday (Eastern).</small>
    </div>
    {!rows.length && <p className="hint pad">{only === 'open' && p.missed.length ? 'All caught up. Nobody is waiting on a call back.' : 'No missed calls.'}</p>}
    {rows.map(m => <div key={m.id} className={`mcall ${done.has(m.id) ? 'done' : ''}`}>
      <span className="mav">{initials(m.who, m.phone)}</span>
      <span className="mmid"><b>{m.who?.name ?? prettyPhone(m.phone)}</b>
        <small>{m.who ? prettyPhone(m.phone) + ' · ' : 'Not in your contacts · '}{fmt(m.at)}{m.afterHours && <em className="ahchip">After hours</em>}{m.via === 'Quo' && <em className="ahchip q">Quo</em>}</small>
        {m.voicemail ? <audio controls preload="none" src={m.voicemail} className="mvm" /> : null}
        {!m.voicemail && <small className="muted">No voicemail</small>}
      </span>
      <span className="mcbtns">
        <button className="btn sm primary" disabled={p.inCall} onClick={() => p.call(m.phone)}>Call back</button>
        {p.textVia && <button className="btn sm" onClick={() => p.goText(m.phone)}>Text</button>}
        {m.who && <button className="btn sm" onClick={() => p.openContact(m.who!.id)}>Open</button>}
        <button className="btn sm" onClick={() => toggle(m.id)}>{done.has(m.id) ? 'Undo done' : 'Done'}</button>
      </span>
    </div>)}
  </div>;
}

// ---------- Keypad ----------
const KEYS: [string, string][] = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '+'], ['#', '']];

function Keypad(p: PhoneProps & { who: (p: string) => Who | null; goText: (phone: string) => void }) {
  const [num, setNum] = useState('');
  const d = num.replace(/\D/g, '');
  const press = (k: string) => { if (p.inCall) p.tone(k); setNum(n => (n + k).slice(0, 20)); };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (/^[0-9*#]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setNum(n => n.slice(0, -1));
      else if (e.key === 'Enter' && d.length >= 10 && !p.inCall) p.call(d);
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  });
  const w = d.length >= 10 ? p.who(digits10(d)) : null;
  const sugg = d.length >= 3 && d.length < 10 ? p.contacts.filter(c => digits10(c.phone).includes(d)).slice(0, 4) : [];
  const recent = useMemo(() => recentCalls(p.events, p.who), [p.events, p.who]);
  const fmtT = (at: number) => new Intl.DateTimeFormat('en-US', { timeZone: p.tz, month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
  const shown = d.length === 10 ? prettyPhone(d) : d.length > 6 && !/[*#]/.test(num) ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 && !/[*#]/.test(num) ? `(${d.slice(0, 3)}) ${d.slice(3)}` : num;
  return <div className="kpwrap">
  <div className="keypad panel">
    <div className="kpdisp">
      <input value={shown} onChange={e => setNum(e.target.value.replace(/[^\d*#]/g, ''))} placeholder="Enter a number" aria-label="Number to call" inputMode="tel" />
      {num && <button className="linkish" onClick={() => setNum(n => n.slice(0, -1))} aria-label="Delete">⌫</button>}
    </div>
    <div className="kpwho">{w ? <button className="linkish" onClick={() => p.openContact(w.id)}>{w.name}</button> : d.length >= 10 ? 'Not in your contacts' : p.inCall ? 'On a call: keys send tones' : ' '}</div>
    {sugg.length > 0 && <div className="kpsugg">{sugg.map(c => <button key={c.id} className="chip" onClick={() => setNum(digits10(c.phone))}>{c.first} {c.last} · {prettyPhone(c.phone)}</button>)}</div>}
    <div className="kpgrid">{KEYS.map(([k, l]) => <button key={k} className="kpkey" onClick={() => press(k)}><b>{k}</b><small>{l}</small></button>)}</div>
    <div className="kpbar">
      <button className="btn kpcall" disabled={p.inCall || d.length < 10} onClick={() => p.call(d)} aria-label="Call">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>
        Call</button>
      {p.textVia && d.length >= 10 && <button className="btn" onClick={() => p.goText(d)}>Text</button>}
    </div>
    {!p.canCall && <p className="hint">Dispatch calling isn&rsquo;t on for you, so this opens your phone app instead.</p>}
  </div>
  <div className="kprecent panel">
    <div className="kprhead"><b>Recent calls</b><small className="muted">Click one to put the number in</small></div>
    {!recent.length && <p className="hint pad">No calls yet.</p>}
    {recent.map(r => <button key={r.id} className={`kpr ${r.kind}`} onClick={() => setNum(r.phone)}>
      <span className="kprico" aria-hidden="true">{r.kind === 'out' ? '↗' : r.kind === 'in' ? '↙' : '✕'}</span>
      <span className="mmid"><b>{r.who?.name ?? prettyPhone(r.phone)}</b><small>{r.kind === 'missed' ? 'Missed' : r.kind === 'in' ? 'Incoming' : 'Outgoing'}{r.secs ? ` · ${Math.floor(r.secs / 60)}m ${String(r.secs % 60).padStart(2, '0')}s` : r.kind === 'out' ? ' · no answer' : ''}</small></span>
      <small className="kprt">{fmtT(r.at)}</small>
    </button>)}
  </div>
  </div>;
}
