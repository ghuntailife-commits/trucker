'use client';
// Likes and comments on the Live sales card (George, 2026-11-30). Reads everyone's reactions every 30 seconds; a like or comment shows at once and is then saved through /api/feed/social.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE, db } from './supabase';
import { applySocial, emptySocial, newReactions, type Social, type SocialAction } from '../team/social';
import type { FeedItem } from '../team/feed';

const KEY = 'dispatch-feed-social';
const local: Record<string, Social> = {};   // the demo's reactions

export type FeedSocial = ReturnType<typeof useFeedSocial>;

export function useFeedSocial(me: { id: string; name: string }, on: boolean, feed: FeedItem[] = []) {
  const [parts, setParts] = useState<Record<string, Social>>({});
  const [error, setError] = useState('');
  const busy = useRef(0);
  const pull = useCallback(async () => {
    if (busy.current) return;   // a save is on its way: don't show the older copy over it
    if (!LIVE) { setParts({ ...local }); return; }
    const { data } = await db().from('kv').select('part,value').eq('key', KEY);
    if (busy.current || !data) return;
    setParts(Object.fromEntries((data as { part: string; value: Social }[]).map(r => [r.part, r.value])));
  }, []);
  useEffect(() => {
    if (!on) return;
    void pull();
    const t = setInterval(() => { if (!document.hidden) void pull(); }, 30_000);
    return () => clearInterval(t);
  }, [on, pull]);
  const act = useCallback(async (a: SocialAction) => {
    setError('');
    setParts(p => { const next = { ...p, [me.id]: applySocial({ ...(p[me.id] ?? emptySocial()), name: me.name }, a, Date.now()) }; if (!LIVE) local[me.id] = next[me.id]; return next; });
    if (!LIVE) return;
    busy.current++;
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/feed/social', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify(a) });
      if (!r.ok) setError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That did not save. Try again.');
    } catch { setError('That did not save. Check your connection and try again.'); }
    busy.current--;
    void pull();
  }, [me.id, me.name, pull]);
  // someone liked or commented on one of your sales: a note, once per browser (the first look announces nothing)
  const [notes, setNotes] = useState<FeedItem[]>([]);
  useEffect(() => {
    if (!on || !feed.length || !Object.keys(parts).length) return;
    const k = `dispatch-social-seen-${me.id}`;
    let seen: Set<string> | null = null;
    try { const v = localStorage.getItem(k); if (v) seen = new Set(JSON.parse(v) as string[]); } catch { /* no storage */ }
    const r = newReactions(parts, me.id, feed, seen, Date.now());
    try { localStorage.setItem(k, JSON.stringify([...new Set([...r.keys, ...(seen ?? [])])].slice(0, 600))); } catch { /* no storage */ }
    if (r.notes.length) setNotes(n => [...r.notes.filter(x => !n.some(y => y.id === x.id)), ...n].slice(0, 4));
  }, [parts, feed, on, me.id]);
  const dismiss = useCallback((id: string) => setNotes(n => n.filter(x => x.id !== id)), []);
  return { parts, act, error, notes, dismiss };
}
