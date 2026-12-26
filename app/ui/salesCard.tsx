'use client';
// Live sales on Home (George, 2026-11-30): every sale on the team as it happens, with likes and comments like a
// social feed. Comments take emojis and GIFs. Other agents' contacts are never named: only the agent who made the
// sale sees whose it was.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeedItem } from '../../src/team/feed';
import type { FeedSocial } from '../../src/live/useFeedSocial';
import { LIVE, db } from '../../src/live/supabase';
import { COMMENT_MAX, gifUrl, salesOf, socialByItem, type PostSocial } from '../../src/team/social';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
const usd = (n = 0) => `$${Math.round(n).toLocaleString('en-US')}`;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const first = (n: string) => n.split(' ')[0];

/** One tap posts these as a comment. */
const QUICK = ['🔥', '👏', '💰', '🎉'];
const EMOJI = ['🔥', '👏', '💰', '🎉', '💪', '🙌', '🚀', '🏆', '💯', '👑', '🥳', '😎', '🤑', '💸', '⭐', '✨', '🙏', '❤️', '😂', '😮', '👊', '🤝', '📈', '🎯', '💎', '🐐', '⚡', '🍾', '🥂', '👍'];

const Heart = ({ on }: { on: boolean }) => <svg width="17" height="17" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>;
const Bubble = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.8A8.4 8.4 0 1 1 21 11.5z" /></svg>;
const Smile = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8M9 9.5h.01M15 9.5h.01" /></svg>;

function Face({ name, photo, sm }: { name: string; photo?: string; sm?: boolean }) {
  return <span className={`sface ${sm ? 'sm' : ''}`}>{photo ? <img src={photo} alt="" /> : initials(name)}</span>;
}

type Gif = { id: string; title: string; url: string; preview: string; w: number; h: number };

/** Search GIPHY (through Dispatch), or paste a GIPHY or Tenor link. */
function GifPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState<{ busy?: boolean; gifs?: Gif[]; error?: string }>({ busy: true });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  useEffect(() => {
    const pasted = gifUrl(q);
    if (pasted) { setSt({}); return; }
    let stop = false;
    const t = setTimeout(async () => {
      if (!LIVE) { setSt({ error: 'nokey' }); return; }
      setSt(s => ({ ...s, busy: true }));
      try {
        const { data } = await db().auth.getSession();
        const r = await fetch(`/api/gif?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
        const j = await r.json() as { gifs?: Gif[]; error?: string };
        if (!stop) setSt(j.gifs ? { gifs: j.gifs } : { error: j.error ?? 'GIF search failed.' });
      } catch (e) { if (!stop) setSt({ error: (e as Error).message }); }
    }, q ? 350 : 0);
    return () => { stop = true; clearTimeout(t); };
  }, [q]);
  const pasted = gifUrl(q);
  return <div className="gifpick" ref={ref} role="dialog" aria-label="Pick a GIF">
    <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search GIFs, or paste a GIPHY or Tenor link" aria-label="Search GIFs" />
    {pasted ? <button className="gifone" onClick={() => onPick(pasted)}><img src={pasted} alt="The GIF from your link" /><span>Post this GIF</span></button>
      : st.error === 'nokey' ? <p className="hint">GIF search turns on once a free GIPHY key is added on Vercel. Until then, paste a link to a GIF from giphy.com or tenor.com here.</p>
      : st.error ? <p className="warnline">{st.error}</p>
      : <div className="gifgrid" aria-busy={!!st.busy}>{(st.gifs ?? []).map(g => <button key={g.id} onClick={() => onPick(g.url)} title={g.title}><img src={g.preview} alt={g.title || 'GIF'} loading="lazy" /></button>)}
        {st.busy && !st.gifs?.length && <p className="hint">Loading…</p>}</div>}
    {!pasted && !st.error && <small className="giphy">Powered by GIPHY</small>}
  </div>;
}

function EmojiPicker({ onPick, onClose }: { onPick: (e: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  return <div className="emojipick" ref={ref} role="dialog" aria-label="Pick an emoji">
    {EMOJI.map(e => <button key={e} onClick={() => onPick(e)} aria-label={`Add ${e}`}>{e}</button>)}
  </div>;
}

function Composer({ who, onSend }: { who: string; onSend: (text: string, gif?: string) => void }) {
  const [text, setText] = useState('');
  const [pop, setPop] = useState<'' | 'emoji' | 'gif'>('');
  const input = useRef<HTMLInputElement>(null);
  const add = (e: string) => {
    const el = input.current, at = el?.selectionStart ?? text.length;
    const next = (text.slice(0, at) + e + text.slice(at)).slice(0, COMMENT_MAX);
    setText(next); setPop('');
    setTimeout(() => { el?.focus(); el?.setSelectionRange(at + e.length, at + e.length); }, 0);
  };
  const send = () => { if (!text.trim()) return; onSend(text); setText(''); };
  return <div className="scompose">
    <form className="scform" onSubmit={e => { e.preventDefault(); send(); }}>
      <input ref={input} placeholder={who} maxLength={COMMENT_MAX} value={text} onChange={e => setText(e.target.value)} aria-label={who} />
      <button type="button" className="sicon" aria-label="Add an emoji" aria-expanded={pop === 'emoji'} onClick={() => setPop(p => (p === 'emoji' ? '' : 'emoji'))}><Smile /></button>
      <button type="button" className="sicon gif" aria-label="Add a GIF" aria-expanded={pop === 'gif'} onClick={() => setPop(p => (p === 'gif' ? '' : 'gif'))}>GIF</button>
      <button className="spost-btn" disabled={!text.trim()}>Post</button>
    </form>
    {pop === 'emoji' && <EmojiPicker onPick={add} onClose={() => setPop('')} />}
    {pop === 'gif' && <GifPicker onPick={url => { onSend(text, url); setText(''); setPop(''); }} onClose={() => setPop('')} />}
  </div>;
}

function Post({ f, s, me, photos, whose, ago, social, fresh }: {
  fresh: boolean;
  f: FeedItem; s: PostSocial; me: string; photos: Record<string, string>; whose?: string; ago: (at: number) => string; social: FeedSocial;
}) {
  const [open, setOpen] = useState(false);
  const liked = s.likes.some(l => l.agent === me), mine = f.agent === me;
  const shown = open ? s.comments : s.comments.slice(-2);
  const send = (text: string, gif?: string) => { void social.act({ do: 'comment', item: f.id, text, id: newId(), ...(gif ? { gif } : {}) }); setOpen(true); };
  const reactions = QUICK.map(emoji => ({ emoji, count: s.comments.filter(c => !c.gif && c.text === emoji).length })).filter(r => r.count);
  const likers = s.likes.slice(0, 3);
  return <li className={fresh ? 'spost arrival' : 'spost'}>
    <div className="shead">
      <Face name={f.name} photo={photos[f.agent]} />
      <div className="swho2"><b>{mine ? 'You' : f.name}</b><span>made a sale · {ago(f.at)}</span></div>
      {!!f.alp && <span className="salp2">{usd(f.alp)}<small>ALP</small></span>}
    </div>
    {whose && <div className="swhose">{whose}</div>}
    {(s.likes.length > 0 || s.comments.length > 0) && <div className="scount">
      {s.likes.length > 0 && <span className="slikers" title={s.likes.map(l => (l.agent === me ? 'You' : l.name)).join(', ')}>
        <span className="sstack">{likers.map(l => <Face key={l.agent} name={l.name} photo={photos[l.agent]} sm />)}</span>
        {s.likes.length} like{s.likes.length === 1 ? '' : 's'}</span>}
      {reactions.map(r => <span key={r.emoji} className="dispatch-reaction">{r.emoji} {r.count}</span>)}
      {s.comments.length > 0 && <button className="slink" onClick={() => setOpen(o => !o)}>{s.comments.length} comment{s.comments.length === 1 ? '' : 's'}</button>}
    </div>}
    <div className="sacts">
      <button className={`sact ${liked ? 'on' : ''}`} aria-pressed={liked} onClick={() => void social.act({ do: liked ? 'unlike' : 'like', item: f.id })}><Heart on={liked} />{liked ? 'Liked' : 'Like'}</button>
      <button className="sact" onClick={() => { setOpen(true); }}><Bubble />Comment</button>
      <span className="squick" aria-label="Quick reactions">{QUICK.map(e => <button key={e} onClick={() => send(e)} aria-label={`Post ${e}`} title={`Post ${e}`}>{e}</button>)}</span>
    </div>
    {s.comments.length > shown.length && <button className="slink more" onClick={() => setOpen(true)}>View all {s.comments.length} comments</button>}
    {shown.length > 0 && <ul className="scomments">{shown.map(c => <li key={c.id}>
      <Face name={c.name} photo={photos[c.agent]} sm />
      <div className="sbubble">
        <div className="sbtop"><b>{c.agent === me ? 'You' : c.name}</b><span className="t">{ago(c.at)}</span>
          {c.agent === me && <button className="scdel" aria-label="Delete your comment" title="Delete your comment" onClick={() => void social.act({ do: 'uncomment', id: c.id })}>×</button>}</div>
        {c.text && <div className={`sctext ${/^\p{Extended_Pictographic}{1,3}$/u.test(c.text.replace(/\s|️/g, '')) ? 'big' : ''}`}>{c.text}</div>}
        {c.gif && <img className="sgif" src={c.gif} alt="GIF" loading="lazy" />}
      </div>
    </li>)}</ul>}
    {(open || s.comments.length > 0) && <Composer who={mine ? 'Add a comment' : `Congratulate ${first(f.name)}`} onSend={send} />}
  </li>;
}

export function SalesCard({ items, me, photos, nameOf, ago, social }: {
  social: FeedSocial; items: FeedItem[]; me: { id: string; name: string; admin: boolean }; photos: Record<string, string>;
  nameOf: (contactId?: string) => string | undefined; ago: (at: number) => string;
}) {
  const by = useMemo(() => socialByItem(social.parts), [social.parts]);
  const sales = useMemo(() => salesOf(items), [items]);
  // A fresh arrival can animate once. Loading history and expanding older posts stay quiet.
  const lastSeen = useRef(sales[0]?.at ?? Date.now());
  const [arrival, setArrival] = useState<string | null>(null);
  const latest = sales[0];
  useEffect(() => {
    if (!latest || latest.at <= lastSeen.current) return;
    lastSeen.current = latest.at;
    if (Math.abs(Date.now() - latest.at) < 120000) setArrival(latest.id);
  }, [latest]);
  const [more, setMore] = useState(false);
  const shown = more ? sales : sales.slice(0, 5);
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const today = sales.filter(f => f.at >= startOfDay.getTime());
  return <section className="hcard salesfeed">
    <header><span className="livedot" aria-hidden="true" /><h2>Live sales</h2>
      {today.length > 0 && <span className="stoday">{today.length} today · {usd(today.reduce((n, f) => n + (f.alp ?? 0), 0))}</span>}</header>
    {social.error && <p className="warnline" role="alert">{social.error}</p>}
    {!sales.length && <div className="sempty"><span aria-hidden="true">🏁</span><p>No sales in the last two weeks yet. The next one shows up here for everyone to cheer on.</p></div>}
    <ul className="sposts">{shown.map(f => <Post key={f.id} fresh={arrival === f.id} f={f} s={by.get(f.id) ?? { likes: [], comments: [] }} me={me.id} photos={photos}
      whose={f.agent === me.id ? nameOf(f.contactId) : undefined} ago={ago} social={social} />)}</ul>
    {sales.length > 5 && <button className="slink more" onClick={() => setMore(m => !m)}>{more ? 'Show fewer' : `Show all ${sales.length} sales`}</button>}
  </section>;
}
