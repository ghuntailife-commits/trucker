'use client';
// Zoom presentations on the agent's own screen (George, 2026-12-07): connected or not, the sign-in link, and a check
// for new Zoom transcripts a minute after opening and every 15 minutes (like Google Meet). The first check looks back
// 90 days. Appointments go along so a Zoom meeting is matched to the appointment it was for.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE, db } from './supabase';
import { signedInAs } from './kvStore';
import type { Contact } from '../rules/types';

export type ZoomState = { status: 'off' | 'setup' | 'connected' | 'reconnect' | 'busy' | 'error'; email?: string | null; error?: string; saved?: number; found?: number; at?: number; skipped?: { title: string; why: string }[] };
async function call(path: string, init: RequestInit = {}) {
  const { data } = await db().auth.getSession();
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
  return r.json().catch(() => ({})) as Promise<Record<string, unknown>>;
}

export function useZoom(agent: string, contacts: Contact[], ready: boolean) {
  const [st, setSt] = useState<ZoomState>({ status: 'off' });
  const [url, setUrl] = useState('');
  const latest = useRef(contacts); latest.current = contacts;
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (!LIVE || signedInAs() !== agent) return;
    const j = await call('/api/zoom/connect');
    if (j.setup) { setSt({ status: 'setup' }); return; }
    setUrl(String(j.url ?? ''));
    setSt(s => ({ ...s, status: j.connected ? (s.status === 'busy' ? 'busy' : 'connected') : 'off', email: (j.email as string | null) ?? null }));
  }, [agent]);
  useEffect(() => { void load(); }, [load]);

  const sync = useCallback(async (manual = false) => {
    if (!LIVE || busy.current || (!manual && signedInAs() !== agent)) return;
    busy.current = true;
    const flag = `dispatch-zoom-backfill-${agent}`;
    let back = false; try { back = !localStorage.getItem(flag); } catch { /* */ }
    const now = Date.now();
    const cs = latest.current.filter(c => c.phone);
    const people = cs.map(c => ({ id: c.id, n: `${c.first} ${c.last}`.trim(), p: c.phone }));
    const appts = cs.filter(c => c.callAt != null && c.callAt < now + 3_600_000 && c.callAt > now - 120 * 86_400_000).map(c => ({ id: c.id, n: `${c.first} ${c.last}`.trim(), p: c.phone, at: c.callAt! }));
    try {
      let saved = 0;
      setSt(s => ({ ...s, status: 'busy' }));
      for (let round = 0; round < (back ? 30 : 5); round++) {
        const j = await call('/api/zoom/sync', { method: 'POST', body: JSON.stringify({ agent, people, appts, days: back ? 90 : 14 }) });
        if (j.error) { setSt(s => ({ ...s, status: 'error', error: String(j.error) })); return; }
        if (j.reconnect) { setSt(s => ({ ...s, status: 'reconnect' })); return; }
        if (!j.connected) { setSt(s => ({ ...s, status: j.setup ? 'setup' : 'off' })); return; }
        saved += Number(j.saved ?? 0);
        setSt(s => ({ ...s, status: j.more ? 'busy' : 'connected', saved, found: Number(j.found ?? 0), at: Date.now(), skipped: (j.skipped as ZoomState['skipped']) ?? [] }));
        if (!j.more) { if (back) try { localStorage.setItem(flag, String(Date.now())); } catch { /* */ } break; }
      }
    } catch (e) { setSt(s => ({ ...s, status: 'error', error: (e as Error).message })); }
    finally { busy.current = false; setSt(s => (s.status === 'busy' ? { ...s, status: 'connected' } : s)); }
  }, [agent]);
  const on = st.status === 'connected' || st.status === 'busy';
  useEffect(() => {
    if (!on || !ready) return;
    const first = setTimeout(() => void sync(), 60_000);
    const t = setInterval(() => void sync(), 15 * 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [on, ready, sync]);
  // back from Zoom's sign-in page: ?zoom=connected starts the first check right away
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('zoom');
    if (!q) return;
    history.replaceState(null, '', location.pathname);
    if (q === 'connected') { void load().then(() => void sync(true)); }
    else setSt(s => ({ ...s, status: 'error', error: q === 'declined' ? 'Zoom was not connected (you said no on Zoom’s page).' : q === 'expired' ? 'That Zoom sign-in took too long. Click Connect Zoom again.' : 'Zoom did not finish connecting. Try Connect Zoom again.' }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(() => { if (url) location.href = url; }, [url]);
  const disconnect = useCallback(async () => { await call('/api/zoom/connect', { method: 'POST', body: '{}' }); setSt({ status: 'off' }); void load(); }, [load]);
  return { ...st, connect, disconnect, sync };
}
export type Zoom = ReturnType<typeof useZoom>;
