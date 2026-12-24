// The Phone tab (George, 2026-11-28): Messages like a texting app, Missed calls (after hours too) and a Keypad.
'use client';
import './phoneDesk.css';
import { peopleOf } from '../../src/pos/policy';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { digits10 } from '../../src/contacts/phones';
import { conversations, missedCalls, recentCalls, prettyPhone, type Convo, type PhoneEvent, type Who } from '../../src/phone/inbox';
import type { PhoneSeen } from '../../src/live/usePhone';
import { TextCost, PicturePick, useCard, textPicture } from './quo';
import { loadHcPhotos } from '../../src/live/hcPhotos';
import { notesNewestFirst } from '../../src/rules/notes';
import { NoteText } from './shared';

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
  /** agents with both Dispatch and Quo texting pick which number sends (George, 2026-12-02) */
  onVia?: (v: 'dispatch' | 'quo') => void;
}

/** Who a number belongs to, from the agent's contacts. */
export function useWho(contacts: Contact[]) {
  return useMemo(() => {
    const m = new Map<string, Who|null>();
    function register(raw:string, id:string, name:string) {
      const d=digits10(raw);
      if(d.length!==10)return;
      const old=m.get(d);
      if(old===null || (old && (old.id!==id || old.name!==name)))m.set(d,null);
      else m.set(d,{id,name:name||prettyPhone(d)});
    }
    for(const c of contacts){
      const people=c.pos?peopleOf(c):[];
      if(people.length){
        for(const person of people)for(const line of person.numbers)register(line.num,c.id,person.name);
      }else for(const n of [c.phone,c.backup])register(n??'',c.id,(c.first+' '+c.last).trim());
    }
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
  const [only,pick]=useState<QueueFilter>('Open'),[query,search]=useState('');
  const [fromCalls,origin]=useState<string|null>(null);
  const goText = (phone: string) => { origin(p.tab==='missed'?digits10(phone):null);setOpen(digits10(phone)); p.setTab('messages'); };
  return <div className="page phonepg">
    <div className="pdTop"><h1>Phone</h1>
    <div className="phonetabs seg" role="tablist" aria-label="Phone">
      <button role="tab" aria-selected={p.tab === 'messages'} className={p.tab === 'messages' ? 'on' : ''} onClick={() => p.setTab('messages')}>Messages{unread > 0 && <em className="sbadge">{unread}</em>}</button>
      <button role="tab" aria-selected={p.tab === 'missed'} className={p.tab === 'missed' ? 'on' : ''} onClick={() => p.setTab('missed')}>Missed calls{newMissed > 0 && <em className="sbadge red" title="New missed calls, including repeats">{newMissed}</em>}</button>
      <button role="tab" aria-selected={p.tab === 'keypad'} className={p.tab === 'keypad' ? 'on' : ''} onClick={() => p.setTab('keypad')}>Keypad</button>
    </div>
    <button className="pdReturn" title="Open callback numbers, including repeat callers once" onClick={()=>{pick('Open');search('');p.setTab('missed')}}>To call back <b>{new Set(missed.filter(x=>!p.st.done.includes(x.id)).map(x=>x.phone.length===10?x.phone:x.id)).size}</b></button></div>
    {p.tab === 'messages' && <Messages {...p} fromCalls={fromCalls} convos={convos} who={who} open={open} setOpen={setOpen} />}
    {p.tab === 'missed' && <MissedList {...p} {...{only,pick,query,search,convos}} missed={missed} goText={goText} />}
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

/** Phone search: name, message words, or a number typed any way ("+1 (305) 555-0101", "555-0101").
 *  Digits only match the number when the search is a number, so "Ethan 5" doesn't list every phone with a 5. */
export function matchesConversation(c: { phone: string; who?: { name?: string } | null; msgs: { text: string }[] }, query: string): boolean {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  if ((c.who?.name ?? '').toLowerCase().includes(term) || c.msgs.some(m => m.text.toLowerCase().includes(term))) return true;
  if (!/^[+().\s\d-]+$/.test(term)) return false;
  const digits = term.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return digits.length > 0 && c.phone.includes(digits);
}

function Messages(p: PhoneProps & { fromCalls:string|null; convos: Convo[]; who: (p: string) => Who | null; open: string | null; setOpen: (p: string | null) => void }) {
  const [q, setQ] = useState('');
  const [newTo, setNewTo] = useState<string | null>(null);
  const [filter,setFilter]=useState<'All'|'Unread'|'They texted last'>('All');
  const list=p.convos.filter(c=>filter==='All'||(filter==='Unread'?c.unread>0:!c.last.mine))
    .filter(c=>matchesConversation(c,q));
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
        <input placeholder="Name, number or message" value={q} onChange={e => setQ(e.target.value)} aria-label="Search texts" />
        <button className="btn sm primary" onClick={() => { setNewTo(''); p.setOpen(null); }} disabled={!p.textVia} title={p.textVia ? 'New text' : 'Texting is not on for you'}>+ New</button>
      </div>
      {newTo != null && <div className="mnew">
        <input autoFocus placeholder="Name or number" value={newTo} onChange={e => setNewTo(e.target.value)} aria-label="Text who"
          onKeyDown={e => { if (e.key === 'Enter' && digits10(newTo).length === 10) { p.setOpen(digits10(newTo)); setNewTo(null); } if (e.key === 'Escape') setNewTo(null); }} />
        {matches.map(c => <button key={c.id} className="mpick" onClick={() => { p.setOpen(digits10(c.phone || c.backup)); setNewTo(null); }}><b>{c.first} {c.last}</b> <small>{prettyPhone(c.phone || c.backup)}</small></button>)}
        {digits10(newTo).length === 10 && !matches.length && <button className="mpick" onClick={() => { p.setOpen(digits10(newTo)); setNewTo(null); }}>Text {prettyPhone(newTo)}</button>}
      </div>}
      <div className="pdFilters" role="group" aria-label="Conversation filters">{(['All','Unread','They texted last'] as const).map(f=>
        <button key={f} aria-pressed={f===filter} onClick={()=>setFilter(f)}>{f}</button>)}</div>
      <div className="mitems">
        {!list.length && <p className="hint pad">{p.convos.length ? 'No texts match.' : 'No texts yet. Texts you send and get show up here.'}</p>}
        {list.map(c => <button key={c.phone} className={`mitem ${p.open === c.phone ? 'on' : ''} ${c.unread ? 'unread' : ''}`} onClick={() => {setNewTo(null);p.setOpen(c.phone)}}>
          <span className="mav">{initials(c.who, c.phone)}</span>
          <span className="mmid"><b>{c.who?.name ?? prettyPhone(c.phone)}</b><small>{c.last.mine ? 'You: ' : ''}{c.last.text}</small></span>
          <span className="mend"><small>{when(c.last.at, p.now, p.tz)}</small>{c.unread > 0 && <i className="mdot" aria-label={`${c.unread} unread`} />}</span>
        </button>)}
      </div>
    </aside>
    <section className="mthread">
      {!cur ? <div className="mempty"><p>Select a conversation to see messages and contact details.</p></div>
        : <Thread extra={cur.phone===p.fromCalls?<button className="btn sm" onClick={()=>p.setTab('missed')}>← Missed calls</button>:null} key={p.me.id+':'+cur.phone} {...p} c={cur as Convo} onBack={() => p.setOpen(null)} />}
    </section>
  </div>;
}

// ---------- one conversation, iMessage style (George, 2026-12-01: times on texts, pictures, richer texting) ----------
const GAP = 60 * 60_000;        // a time header when an hour passes between texts
const GROUP = 5 * 60_000;       // texts from the same side within 5 minutes sit together; the time shows under the last one
const clockT = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(t);
const fullT = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t);
/** "Today 2:47 PM", "Yesterday 9:10 AM", "Monday 4:12 PM", "Nov 3 4:12 PM" */
export function stampLabel(at: number, now: number, tz: string): string {
  const day = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
  const d = day(at);
  const head = d === day(now) ? 'Today' : d === day(now - 86_400_000) ? 'Yesterday'
    : now - at < 6 * 86_400_000 ? new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(at)
    : new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }).format(at);
  return `${head} ${clockT(at, tz)}`;
}
/** Web links and phone numbers in a text become tappable. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+|www\.[^\s]+|\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b)/g);
  return <>{parts.map((x, i) => i % 2 === 0 ? x
    : /^\(?\d/.test(x) ? <a key={i} href={`tel:${x.replace(/\D/g, '').slice(-10)}`}>{x}</a>
    : <a key={i} href={/^www\./.test(x) ? `https://${x}` : x} target="_blank" rel="noopener noreferrer">{x}</a>)}</>;
}
const QUICK = ['Sounds good!', 'What time works best for you?', 'I just tried calling you. Give me a call back when you can.', "I'll call you in 5 minutes.", 'Thank you!'];
const EMOJI_T = ['👍', '😊', '🙏', '👋', '🎉', '✅', '📞', '📅', '🙌', '😂', '❤️', '🔥', '💯', '👌', '🤝', '⏰'];
const drafts = new Map<string, string>();   // an unsent text stays with its conversation while you look at others

function Thread(p: PhoneProps & { c: Convo; onBack: () => void; inWindow?: boolean; extra?: ReactNode }) {
  const { c } = p;
  const draftKey=p.me.id+':'+c.phone;
  const [body, setBodyRaw] = useState(() => drafts.get(draftKey) ?? '');
  const setBody = (v: string) => { setBodyRaw(v); if (v) drafts.set(draftKey, v); else drafts.delete(draftKey); };
  const [pic, setPic] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [tray, setTray] = useState<'' | 'emoji' | 'quick' | 'picture'>('');
  const [dropping, setDropping] = useState(false);
  // pictures go from the Dispatch number: shown whenever the agent can send them, and picking one switches to Dispatch
  // (George, 2026-12-02: "no attach image or business card or send hardcard option on the text tab")
  const canPics = !!p.me.twilioText && !!p.me.twilioMms && (p.textVia === 'dispatch' || !!p.onVia);
  const mms = canPics;
  const card = useCard(p.me.id, mms);
  const contact = c.who ? p.contacts.find(x => x.id === c.who!.id) : undefined;
  const [hcPics, setHcPics] = useState<string[]>([]);
  useEffect(() => { setHcPics([]); if (!mms || !contact) return; let live = true; loadHcPhotos(p.me.id, contact.id).then(x => { if (live) setHcPics(x); }).catch(() => {}); return () => { live = false; }; }, [mms, p.me.id, contact?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickPic = (v: string) => { setPic(v); if(!v)setTray(''); if (v && p.textVia !== 'dispatch') p.onVia?.('dispatch'); };
  // contact info open by default (George, 2026-12-20: "a way to open more info about the contact being texted"); remembered
  const [hist, setHist0] = useState(false);
  useEffect(() => { try { setHist0(window.innerWidth>=801 && localStorage.getItem('dispatch-text-info') !== '0'); } catch { setHist0(true); } }, []);
  const setHist = (v: boolean) => { setHist0(v); try { localStorage.setItem('dispatch-text-info', v ? '1' : '0'); } catch { /* */ } };
  const box = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [c.phone, c.msgs.length]);
  useEffect(() => { setBodyRaw(drafts.get(draftKey) ?? ''); setPic(''); setErr(''); setTray(''); }, [draftKey]);
  const send = async () => {
    if (busy || (!body.trim() && !pic)) return;
    setBusy(true); setErr('');
    let e:string|null;
    try { e=await p.send(c.phone,body.trim(),pic); }
    catch { e='Text status unknown. Check the conversation before retrying.'; }
    setBusy(false);
    if (e) setErr(e); else { if(drafts.get(draftKey)===body)setBody(''); setPic(''); setTray(''); }
  };
  /** puts text where the cursor is */
  const insert = (t: string) => {
    const el = ta.current; const at = el ? el.selectionStart : body.length, end = el ? el.selectionEnd : body.length;
    const next = body.slice(0, at) + t + body.slice(end); setBody(next);
    requestAnimationFrame(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = at + t.length; } });
  };
  // a picture pasted or dropped in (picture texts on)
  const takeFile = async (f: File | null | undefined) => {
    if (!f || !f.type.startsWith('image/')) return false;
    if (!mms) { setErr('Picture texts are off. George can turn them on in Settings.'); return true; }
    try { pickPic(await textPicture(f)); } catch (e) { setErr((e as Error).message); }
    return true;
  };
  const name = c.who?.name ?? prettyPhone(c.phone);
  const lastMine = [...c.msgs].reverse().find(m => m.mine);
  return <>
    <header className="mthead">
      <button className="linkish mback" onClick={p.onBack} aria-label={p.inWindow ? 'Close' : 'Back to conversations'}>{p.inWindow ? '×' : '‹'}</button>
      <button className="mtwhobtn" onClick={() => contact && setHist(!hist)} disabled={!contact} title={contact ? 'Show or hide their info' : undefined}>
        <span className="mav">{initials(c.who, c.phone)}</span>
        <span className="mtwho"><b>{name}</b><small>{prettyPhone(c.phone)}</small></span></button>
      <span className="mtbtns">
        <button className="btn sm callgo" disabled={p.inCall} onClick={() => p.call(c.phone)}><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg>Call</button>
        {contact && <button className={`btn sm ${hist ? 'on' : ''}`} onClick={() => setHist(!hist)} title="Their details, calls, no-shows and notes">{hist ? 'Hide info' : 'Contact info'}</button>}
        {c.who && <button className="btn sm pdOpen" onClick={() => p.openContact(c.who!.id)}>Open contact</button>}
        {p.extra}
      </span>
    </header>
    {hist && contact && <ContactHistory c={contact} onClose={() => setHist(false)} onCall={p.call} inCall={p.inCall} onOpen={() => p.openContact(contact.id)} />}
    <div className={`mbody ${dropping ? 'dropping' : ''}`} ref={box}
      onDragOver={e => { if (p.textVia && [...e.dataTransfer.items].some(i => i.type.startsWith('image/'))) { e.preventDefault(); setDropping(true); } }}
      onDragLeave={() => setDropping(false)}
      onDrop={e => { setDropping(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) { e.preventDefault(); void takeFile(f); } }}>
      {!c.msgs.length && <p className="hint pad">No texts with {name} yet.</p>}
      {c.msgs.map((m, i) => {
        const prev = c.msgs[i - 1], next = c.msgs[i + 1];
        const header = !prev || m.at - prev.at > GAP || dayLabel(prev.at, p.tz) !== dayLabel(m.at, p.tz);
        const endsGroup = !next || next.mine !== m.mine || next.at - m.at > GROUP;
        const startsGroup = header || !prev || prev.mine !== m.mine || m.at - prev.at > GROUP;
        return <div key={m.id} className={`mrow ${startsGroup ? 'gstart' : ''}`}>
          {header && <div className="mday">{stampLabel(m.at, p.now, p.tz)}</div>}
          <div className={`tmsg ${m.mine ? 'me' : 'them'} ${endsGroup ? 'tail' : ''}`} title={`${fullT(m.at, p.tz)} · ${m.mine ? 'sent' : 'received'} via ${m.via}`}>
            {m.pics?.map((u, k) => <a key={k} className="mpic" href={u} target="_blank" rel="noopener noreferrer" title="Open the picture"><img src={u} alt="Picture" loading="lazy" onError={e => { (e.currentTarget.parentElement as HTMLElement).replaceWith(Object.assign(document.createElement('em'), { textContent: '[a picture]' })); }} /></a>)}
            {m.text && <span><Linked text={m.text} /></span>}
          </div>
          {m.failed ? <small className="mfail">Not delivered · {clockT(m.at, p.tz)}</small>
            : endsGroup && <small className={`mtime ${m.mine ? 'me' : 'them'}`}>{m === lastMine ? `${m.via === 'Quo' ? 'Delivered' : 'Sent'} · ` : ''}{clockT(m.at, p.tz)}</small>}
        </div>;
      })}
      {dropping && <div className="mdrop">Drop the picture to add it to your text</div>}
    </div>
    {p.textVia ? <div className="mcompose pdCompose">
      <div className="pdTools">
      <div className="pdExtras">
        {mms&&<button disabled={busy} aria-expanded={tray==='picture'} onClick={()=>setTray(tray==='picture'?'':'picture')}>＋ Picture</button>}
        <button disabled={busy} aria-expanded={tray==='quick'} onClick={()=>setTray(tray==='quick'?'':'quick')}>Quick replies</button>
        <button disabled={busy} aria-expanded={tray==='emoji'} onClick={()=>setTray(tray==='emoji'?'':'emoji')} aria-label="Emoji" title="Emoji">☺</button>
      </div>
      {p.onVia && p.me.twilioText ? <div className="qrow mvia"><div className="seg mini" role="group" aria-label="Send from">
        <button className={p.textVia === 'dispatch' ? 'on' : ''} onClick={() => p.onVia!('dispatch')}>Dispatch</button>
        <button className={p.textVia === 'quo' ? 'on' : ''} disabled={busy||!!pic} title={pic?"Remove the picture to use Quo":undefined} onClick={() => p.onVia!('quo')}>Quo</button></div>
        {p.textVia === 'quo' && mms && <small className="muted">Pictures send from Dispatch</small>}</div>:<small>From {p.textVia==='dispatch'?'Dispatch':'Quo'}</small>}
      </div>
      {mms && (tray==="picture"||pic) && <PicturePick pic={pic} card={card.img} onPick={pickPic} onSaveCard={card.save} extra={hcPics} />}
      {tray === 'emoji' && <div className="mtray" aria-label="Emoji">{EMOJI_T.map(e => <button key={e} onClick={() => insert(e)} aria-label={`Add ${e}`}>{e}</button>)}</div>}
      {tray === 'quick' && <div className="mtray quick" aria-label="Quick replies">{QUICK.map(t => <button key={t} onClick={() => { insert(t); setTray(''); }}>{t}</button>)}</div>}
      <div className="mcrow">
        <textarea disabled={busy} ref={ta} rows={2} placeholder={`Text ${c.who ? c.who.name.split(' ')[0] : 'them'}…`} value={body} onChange={e => setBody(e.target.value)} aria-label="Text message"
          onPaste={e => { const f = [...e.clipboardData.items].find(i => i.type.startsWith('image/'))?.getAsFile(); if (f) { e.preventDefault(); void takeFile(f); } }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.innerWidth>800) { e.preventDefault(); void send(); } }} />
        <button className="btn primary" disabled={busy || (!body.trim() && !pic)} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
      </div>
      <div className="qmeta">{pic ? <span className="tcost">{body.length} characters · <b>picture text</b> (about 3¢)</span> : <TextCost text={body} onFix={setBody} />}
        <small className="muted">{p.inWindow?'Enter to send':'Enter to send · Shift + Enter for a new line'}</small></div>
      {err && <p className="warnline">{err}</p>}
    </div> : <p className="hint pad">Texting isn&rsquo;t turned on for you. Ask George to turn on Dispatch texting in Settings.</p>}
  </>;
}

/** The contact's record at a glance, over the texts: where they stand, then every note newest first (calls, no-shows, texts). */
function ContactHistory({ c, onClose, onCall, inCall, onOpen }: { c: Contact; onClose: () => void; onCall: (p: string) => void; inCall: boolean; onOpen: () => void }) {
  const notes = notesNewestFirst(c.notes);
  const fmtAt = (t: number | null) => (t ? new Intl.DateTimeFormat('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t) : '');
  const facts: [string, string][] = ([['Result', c.tag || 'None yet'], ['Dials', String(c.dials)], ['Last dialed', fmtAt(c.lastDialed)], ['Next', c.callAt ? fmtAt(c.callAt) : ''],
    ['No-shows', c.noShowTries ? String(c.noShowTries) : ''], ['Company', c.company], ['Job', c.job], ['Where', [c.city, c.state].filter(Boolean).join(', ')], ['Email', c.email ?? '']] as [string, string][]).filter(([, v]) => v);
  const phones = c.pos ? [] : [c.phone, c.backup].filter(x => digits10(x ?? '').length === 10);
  return <div className="mhist">
    <div className="mhhead"><b>{c.first} {c.last}{c.pos?" household":""}</b>{c.tag && <span className="mhtag">{c.tag}</span>}<span className="mhsp" />
      <button className="linkish" onClick={onOpen}>Open full record</button><button className="linkish" onClick={onClose}>Hide</button></div>
    {phones.length > 0 && <div className="mhphones">{phones.map((ph, i) => <button key={ph} className="mhph" disabled={inCall} onClick={() => onCall(ph)} title={`Call ${i ? 'backup' : 'main'} number`}>
      <i aria-hidden>☎</i>{prettyPhone(digits10(ph))}<small>{i ? 'backup' : 'main'}</small></button>)}
      {c.linkedin && <a className="mhph li" href={c.linkedin.startsWith('http') ? c.linkedin : `https://${c.linkedin}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>}</div>}
    <div className="mhfacts">{facts.map(([k, v]) => <span key={k}><small>{k}</small>{v}</span>)}</div>
    <div className="mhnotesh">Notes, newest first</div>
    {notes.length ? notes.map((l, i) => { const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/); return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>; })
      : <p className="hint">No notes yet.</p>}
  </div>;
}

/** A small window with one contact's whole text conversation, over any page (George, 2026-12-02: Text on Appointments). */
export function PhoneWindow(p: Omit<PhoneProps, 'tab' | 'setTab'> & { phone: string; onClose: () => void; onTemplates?: () => void }) {
  const who = useWho(p.contacts);
  const d = digits10(p.phone);
  const c: Convo = useMemo(() => conversations(p.events, who, p.st.seen).find(x => x.phone === d)
    ?? { phone: d, who: who(d), msgs: [], last: null as unknown as Convo['last'], unread: 0 }, [p.events, who, p.st.seen, d]);
  // opening it marks the texts read
  useEffect(() => {
    if (!c.msgs.length) return;
    const last = c.msgs[c.msgs.length - 1].at;
    if ((p.st.seen[c.phone] ?? 0) < last) p.save(s => ({ ...s, seen: { ...s.seen, [c.phone]: last } }));
  }, [c.phone, c.msgs.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="phonewin msgs has" role="dialog" aria-label={`Texts with ${c.who?.name ?? prettyPhone(d)}`}>
    <section className="mthread"><Thread key={p.me.id+':'+c.phone} {...p} tab="messages" setTab={() => {}} c={c} onBack={p.onClose} inWindow
      extra={p.onTemplates && p.textVia ? <button className="btn sm" onClick={p.onTemplates} title="Your saved texts, like appointment reminders">Saved texts</button> : null} /></section>
  </div>;
}

// ---------- Missed calls ----------
type Miss = ReturnType<typeof missedCalls>[number];
type QueueFilter='Open'|'Voicemail'|'After hours'|'Done';
function MissedList(p: PhoneProps & { missed: Miss[]; goText: (phone: string) => void; convos:Convo[]; only:QueueFilter; pick:(f:QueueFilter)=>void; query:string; search:(q:string)=>void }) {
  const {only,pick,query,search}=p;
  const [undo,setUndo]=useState<{ids:string[];reopened:boolean}|null>(null);
  useEffect(() => { const top=p.missed[0]?.at??0; if(top>p.st.missedSeen)p.save(s=>({...s,missedSeen:Math.max(top,s.missedSeen)})); },[p.missed[0]?.at]);
  const done=new Set(p.st.done);
  const filters:QueueFilter[]=['Open','Voicemail','After hours','Done'];
  const lists=filters.map(f=>p.missed.filter(m=>f==='Done'?done.has(m.id):!done.has(m.id)&&(f==='Open'||(f==='Voicemail'?!!m.voicemail:m.afterHours))));
  const key=(m:Miss)=>m.phone.length===10?m.phone:'private-'+m.id;
  const groups=new Map<string,Miss[]>(),q=query.trim().toLowerCase(),digits=q.replace(/\D/g,'');
  for(const m of lists[filters.indexOf(only)]){
    if(q&&!m.who?.name.toLowerCase().includes(q)&&!(digits&&m.phone.includes(digits)))continue;
    const id=key(m),calls=groups.get(id)??[];
    calls.push(m);groups.set(id,calls);
  }
  const last=new Map(p.convos.map(x=>[x.phone,x.last]));
  const fmt=(at:number)=>stampLabel(at,p.now,p.tz);
  function update(ids:string[],reopen:boolean){
    p.save(s=>{
      const next=new Set(s.done);
      for(const id of ids)if(reopen)next.delete(id);else next.add(id);
      // Retain every completion still in the loaded feed, including during undo.
      const loaded=new Set(p.missed.map(m=>m.id));
      const tail=[...next].filter(id=>!loaded.has(id)).slice(-500);
      return {...s,done:[...tail,...[...next].filter(id=>loaded.has(id))]};
    });
  }
  return <div className="cbDesk">
    <div className="cbHeading"><div><h2>Callback queue</h2><p>{lists[0].length} open {lists[0].length===1?'call':'calls'} · Repeat calls are grouped by number. Mark done after following up.</p></div>
      <input type="search" aria-label="Search missed calls" placeholder="Search name or number" value={query} onChange={e=>search(e.target.value)}/></div>
    <div className="cbFilters" role="group" aria-label="Filter missed calls">{filters.map((f,i)=>
      <button key={f} aria-pressed={f===only} onClick={()=>pick(f)}>{f} <b>{new Set(lists[i].map(key)).size}</b></button>)}</div>
    {undo&&<div className="cbUndo" role="status">{undo.ids.length} {undo.ids.length===1?'call':'calls'} {undo.reopened?'reopened':'marked done'}
      <button className="linkish" onClick={()=>{update(undo.ids,!undo.reopened);setUndo(null)}}>Undo</button></div>}
    {!groups.size?<p className="cbEmpty">{q?'No matching calls.':only==='Open'?'All caught up. No open callbacks.':'No calls in this view.'}</p>:<>
      <div className="cbGrid cbLabels"><span>Caller</span><span>Last missed call</span><span>Follow-up context</span><span>Actions</span></div>
      {[...groups].map(([id,calls])=>{
        const m=calls[0],msg=last.get(m.phone),vm=calls.find(x=>x.voicemail),valid=m.phone.length===10;
        const label=m.who?.name||(valid?prettyPhone(m.phone):'Unknown caller');
        const reopen=only==='Done';
        return <article key={id} className="cbGrid cbEntry">
          <div className="cbPerson"><span className="mav">{valid?initials(m.who,m.phone):'?'}</span><div>
            {m.who?<button className="linkish" title="Open contact" onClick={()=>p.openContact(m.who!.id)}>{label}</button>:<b>{label}</b>}
            <small>{m.who?prettyPhone(m.phone):valid?'No unique contact match':'Number unavailable'}</small></div></div>
          <div><strong>{fmt(m.at)}</strong><small>{m.via}{m.afterHours&&<em>After hours</em>}</small>
          {calls.length>1&&<details><summary>{calls.length} missed calls</summary>{calls.map(x=><div key={x.id}><small>{fmt(x.at)} · {x.via}</small>
            {x!==vm&&x.voicemail&&<audio preload="none" controls src={x.voicemail}/>}</div>)}</details>}</div>
          <div className="cbContext">{vm?<><b>Voicemail · {clockT(vm.at,p.tz)}</b><audio controls preload="none" src={vm.voicemail}/></>:msg?<><small>{msg.failed?'Text failed':msg.mine?'You texted':'They texted'} {msg.at>m.at?'after the call':'before the call'}</small><span>{msg.text}</span></>:<small>No voicemail or texts</small>}</div>
          <div className="cbActions"><button className="btn sm primary" disabled={p.inCall||!valid} onClick={()=>p.call(m.phone)}>Call back</button>
            {p.textVia&&<button className="btn sm" disabled={!valid} onClick={()=>p.goText(m.phone)}>Text</button>}
            <button className="btn sm cbDone" onClick={()=>{const ids=calls.map(x=>x.id);update(ids,reopen);setUndo({ids,reopened:reopen})}}>{reopen?'Reopen':'Done'}{calls.length>1?' ('+calls.length+')':''}</button></div>
        </article>
      })}</>}
    <footer>After hours includes Sundays and calls before 9 AM or from 9 PM Eastern. Voicemail and After hours show open calls only.</footer>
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
    <div className="kpwho">{w ? <button className="linkish" onClick={() => p.openContact(w.id)}>{w.name}</button> : d.length >= 10 ? 'No unique match' : p.inCall ? 'On a call: keys send tones' : ' '}</div>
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
