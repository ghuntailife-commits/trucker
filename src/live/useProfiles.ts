// Everyone's display name and photo (George, 2026-11-28). Live: /api/profile, checked every 5 minutes. Demo: this browser.
import { useCallback, useEffect, useState } from 'react';
import { LIVE, db } from './supabase';
import type { Profile } from '../team/profile';

const DEMO_KEY = 'dispatch-demo-profiles';
async function token() { const { data } = await db().auth.getSession(); return data.session?.access_token ?? ''; }

export function useProfiles(me: string) {
  const [all, setAll] = useState<Record<string, Profile>>({});
  const load = useCallback(async () => {
    if (!LIVE) { try { setAll(JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')); } catch { /* none */ } return; }
    const t = await token(); if (!t) return;
    const r = await fetch('/api/profile', { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) as { profiles?: Record<string, Profile> } | null : null;
    if (j?.profiles) setAll(j.profiles);
  }, []);
  useEffect(() => { void load(); const i = setInterval(() => void load(), 300_000); return () => clearInterval(i); }, [load]);
  /** Saves my own profile; null when saved, else why not. */
  const save = useCallback(async (p: Profile): Promise<string | null> => {
    if (!LIVE) { const next = { ...all, [me]: p }; setAll(next); try { localStorage.setItem(DEMO_KEY, JSON.stringify(next)); } catch { /* this visit only */ } return null; }
    const r = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(p) }).catch(() => null);
    if (!r) return 'Could not reach Dispatch. Try again.';
    if (!r.ok) return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${r.status})`;
    setAll(a => ({ ...a, [me]: p }));
    return null;
  }, [all, me]);
  return { all, mine: all[me] ?? null, save };
}
