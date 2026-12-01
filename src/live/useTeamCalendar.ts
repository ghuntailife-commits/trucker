'use client';
// Loads the team calendar for the days on screen (src/calendar/team.ts): live from the server, demo from this browser.
import { useEffect, useState } from 'react';
import { LIVE, db } from './supabase';
import { loadState } from '../app-store/store';
import { storageKey } from '../app-store/agentSeeds';
import { teamRows, type TeamRow } from '../calendar/team';
import type { Contact } from '../rules/types';

export function useTeamCalendar(agents: string[], from: number, to: number) {
  const [rows, setRows] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sig = agents.join(',');
  useEffect(() => {
    if (!agents.length) { setRows([]); return; }
    let live = true; setLoading(true); setError('');
    const load = async (): Promise<TeamRow[]> => {
      if (LIVE) {
        const { data } = await db().auth.getSession();
        const token = data.session?.access_token;
        const r = await fetch(`/api/team/calendar?from=${from}&to=${to}&agents=${encodeURIComponent(sig)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const j = await r.json() as { rows?: TeamRow[]; error?: string };
        if (!r.ok || !j.rows) throw new Error(j.error ?? `Team calendar failed (${r.status})`);
        return j.rows;
      }
      const out: TeamRow[] = [];
      for (const a of agents) {
        const s = await loadState<{ contacts?: Contact[] }>(storageKey(a as never)).catch(() => null);
        out.push(...teamRows(a, s?.contacts ?? [], from, to));
      }
      return out;
    };
    const go = () => load().then(r => { if (live) setRows(r); }, e => { if (live) setError((e as Error).message); }).finally(() => { if (live) setLoading(false); });
    go();
    const t = setInterval(go, 2 * 60_000);   // keep it fresh while it's open
    return () => { live = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, from, to]);
  return { rows, loading, error };
}
