'use client';
// Likes and comments on the Live sales card (George, 2026-11-30). Reads everyone's reactions every 20 seconds while
// the card is on screen; a like or comment shows at once and is then saved through /api/feed/social.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE, db } from './supabase';
import { applySocial, emptySocial, type Social, type SocialAction } from '../team/social';

const KEY = 'dispatch-feed-social';
const local: Record<string, Social> = {};   // the demo's reactions

export function useFeedSocial(me: { id: string; name: string }, on: boolean) {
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
    const t = setInterval(() => { if (!document.hidden) void pull(); }, 20_000);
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
  return { parts, act, error };
}
