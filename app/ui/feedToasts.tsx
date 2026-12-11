'use client';
// Team feed notes (George, 2026-11-27): sage green, bottom left, 8 seconds each, gone by themselves. Your own news says "you" and
// is marked; leads assigned to you have a button to go find them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { feedText, type FeedItem } from '../../src/team/feed';
import { SwipeAway } from './shared';

/** How long each note stays (George, 2026-11-30: they should go away by themselves, without a click). */
const SHOW_MS = 8_000;

export function FeedToasts({ toasts, me, nameOf, dismiss, onLeads }: {
  toasts: FeedItem[]; me: string; nameOf: (contactId?: string) => string | undefined; dismiss: (id: string) => void; onLeads: () => void;
}) {
  // each note has its own clock from when it first showed; the mouse over the notes holds them
  const since = useRef(new Map<string, number>());
  const hold = useRef(false);
  // slides off to the left, then goes (George, 2026-11-30)
  const [leaving, setLeaving] = useState<string[]>([]);
  const goAway = useCallback((id: string) => {
    setLeaving(l => (l.includes(id) ? l : [...l, id]));
    setTimeout(() => { dismiss(id); setLeaving(l => l.filter(x => x !== id)); }, 420);
  }, [dismiss]);
  useEffect(() => {
    if (!toasts.length) return;
    const now = Date.now();
    for (const f of toasts) if (!since.current.has(f.id)) since.current.set(f.id, now);
    const t = setInterval(() => {
      if (hold.current) return;
      const n = Date.now();
      for (const f of toasts) if (n - (since.current.get(f.id) ?? n) >= SHOW_MS) { since.current.delete(f.id); goAway(f.id); }
    }, 500);
    return () => clearInterval(t);
  }, [toasts, goAway]);
  if (!toasts.length) return null;
  return <div className="feedtoasts" role="status" aria-live="polite" onMouseEnter={() => { hold.current = true; }} onMouseLeave={() => { hold.current = false; const n = Date.now(); for (const f of toasts) since.current.set(f.id, n - SHOW_MS + 3_000); }}>{toasts.map(f => { const x = feedText(f, me, nameOf(f.contactId)); return (
    <SwipeAway key={f.id} onGone={() => dismiss(f.id)} className={`feedtoast ${x.mine ? 'mine' : ''} k-${f.kind}${leaving.includes(f.id) ? ' leaving' : ''}`}>
      <div>{x.mine && <span className="youtag">{f.kind === 'leads' ? 'For you' : 'You'}</span>}<b>{x.text}</b>{x.sub && <small>{x.sub}</small>}</div>
      {x.mine && f.kind === 'leads' && <button className="btn sm" onClick={() => { onLeads(); goAway(f.id); }}>Show me</button>}
      <button className="x" aria-label="Close" onClick={() => goAway(f.id)}>×</button>
    </SwipeAway>); })}</div>;
}
