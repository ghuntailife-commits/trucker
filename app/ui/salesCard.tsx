'use client';
// Live sales on Home (George, 2026-11-30): every sale on the team as it happens, with likes and comments like a
// social feed. Other agents' contacts are never named: only the agent who made the sale sees whose it was.
import { useMemo, useState } from 'react';
import type { FeedItem } from '../../src/team/feed';
import { useFeedSocial } from '../../src/live/useFeedSocial';
import { COMMENT_MAX, likedBy, salesOf, socialByItem } from '../../src/team/social';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
const usd = (n = 0) => `$${Math.round(n).toLocaleString('en-US')}`;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const Heart = ({ on }: { on: boolean }) => <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>;
const Bubble = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.8A8.4 8.4 0 1 1 21 11.5z" /></svg>;

export function SalesCard({ items, me, photos, nameOf, ago }: {
  items: FeedItem[]; me: { id: string; name: string; admin: boolean }; photos: Record<string, string>;
  nameOf: (contactId?: string) => string | undefined; ago: (at: number) => string;
}) {
  const social = useFeedSocial(me, true);
  const by = useMemo(() => socialByItem(social.parts), [social.parts]);
  const sales = useMemo(() => salesOf(items), [items]);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const shown = more ? sales : sales.slice(0, 4);
  const send = (item: string) => { const text = (draft[item] ?? '').trim(); if (!text) return; void social.act({ do: 'comment', item, text, id: newId() }); setDraft(d => ({ ...d, [item]: '' })); setOpen(o => ({ ...o, [item]: true })); };
  return <section className="hcard salesfeed">
    <header><span className="livedot" aria-hidden="true" /><h2>Live sales</h2><span className="hint">The whole team, as they happen</span></header>
    {social.error && <p className="warnline" role="alert">{social.error}</p>}
    {!sales.length && <p className="hint">No sales in the last two weeks yet. The next one shows up here for everyone to cheer on.</p>}
    <ul className="sposts">{shown.map(f => {
      const s = by.get(f.id) ?? { likes: [], comments: [] };
      const liked = s.likes.some(l => l.agent === me.id), mine = f.agent === me.id;
      const whose = mine ? nameOf(f.contactId) : undefined;
      const all = open[f.id], comments = all ? s.comments : s.comments.slice(-2);
      return <li key={f.id} className="spost">
        <span className="sface">{photos[f.agent] ? <img src={photos[f.agent]} alt="" /> : initials(f.name)}</span>
        <div className="sbody">
          <div className="sline"><b>{mine ? 'You' : f.name}</b> made a sale <span className="t">{ago(f.at)}</span></div>
          <div className="salp">{usd(f.alp)} <small>ALP</small>{whose && <span className="swho"> · {whose}</span>}</div>
          <div className="sacts">
            <button className={`sact ${liked ? 'on' : ''}`} aria-pressed={liked} onClick={() => void social.act({ do: liked ? 'unlike' : 'like', item: f.id })}><Heart on={liked} />{liked ? 'Liked' : 'Like'}{s.likes.length ? <span className="n">{s.likes.length}</span> : null}</button>
            <button className="sact" onClick={() => { setOpen(o => ({ ...o, [f.id]: true })); setTimeout(() => document.getElementById(`sc-${f.id}`)?.focus(), 0); }}><Bubble />Comment{s.comments.length ? <span className="n">{s.comments.length}</span> : null}</button>
            {s.likes.length > 0 && <span className="slikes">{likedBy(s.likes, me.id)}</span>}
          </div>
          {s.comments.length > comments.length && <button className="smore" onClick={() => setOpen(o => ({ ...o, [f.id]: true }))}>View all {s.comments.length} comments</button>}
          {comments.length > 0 && <ul className="scomments">{comments.map(c => <li key={c.id}>
            <span className="sface sm">{photos[c.agent] ? <img src={photos[c.agent]} alt="" /> : initials(c.name)}</span>
            <span className="sctext"><b>{c.agent === me.id ? 'You' : c.name}</b> {c.text} <span className="t">{ago(c.at)}</span></span>
            {c.agent === me.id && <button className="scdel" aria-label="Delete your comment" title="Delete your comment" onClick={() => void social.act({ do: 'uncomment', id: c.id })}>×</button>}
          </li>)}</ul>}
          {(all || s.comments.length > 0) && <form className="scform" onSubmit={e => { e.preventDefault(); send(f.id); }}>
            <input id={`sc-${f.id}`} aria-label={`Comment on ${mine ? 'your' : `${f.name}'s`} sale`} placeholder={mine ? 'Add a comment' : `Congratulate ${f.name.split(' ')[0]}`} maxLength={COMMENT_MAX} value={draft[f.id] ?? ''} onChange={e => setDraft(d => ({ ...d, [f.id]: e.target.value }))} />
            <button className="btn sm primary" disabled={!(draft[f.id] ?? '').trim()}>Post</button>
          </form>}
        </div>
      </li>;
    })}</ul>
    {sales.length > 4 && <button className="smore" onClick={() => setMore(m => !m)}>{more ? 'Show fewer' : `Show all ${sales.length} sales`}</button>}
  </section>;
}
