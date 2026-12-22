'use client';
// Google Calendar in the browser (George, 2026-11-26): connect once, then every booked appointment and callback is kept
// on the agent's Google Calendar (the server does the Google calls: app/api/calendar). Appointments moved in Google
// Calendar move in Dispatch. Runs a few seconds after any change, and every 5 minutes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE, db } from './supabase';
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';
import { eventNote } from '../brief/text';
import { eventFor } from '../calendar/events';
import { eventMins } from '../calendar/duration';
import { googleChange, type SentBooking } from '../calendar/reschedule';
import { signedInAs } from './kvStore';
import { addNote } from '../rules/engine';
import { mdTime } from '../rules/time';
import { useMyEvents } from '../app-store/useMyEvents';
import { GOOGLE_COLOR, type CalLook } from '../calendar/colors';
import { occurrencesBetween, type MyEvent } from '../calendar/myEvents';
import type { WantedEvent, Move, OtherEvent } from '../calendar/google';

export type CalState = { status: 'off' | 'checking' | 'connected' | 'reconnect' | 'error'; email?: string | null; error?: string; lastSync?: number; others?: OtherEvent[] };
/** Google Meet presentations (George, 2026-11-27): 'reconnect' = Google hasn't given permission to read Meet transcripts yet. */
export type MeetState = { status: 'idle' | 'busy' | 'reconnect' | 'error'; error?: string; saved?: number; at?: number; found?: number; waiting?: number; done?: number; skipped?: { title: string; why: string }[]; unmatched?: { eventId: string; title: string; at: number }[] };

async function call(path: string, init: RequestInit = {}) {
  const { data } = await db().auth.getSession();
  const token = data.session?.access_token;
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  return r.json();
}

/** Every appointment and callback Dispatch wants on the calendar (from two hours ago on), plus the agent's own events
 * (George, 2026-11-27), repeats spread over the next five weeks. */
export function wantedEvents(contacts: Contact[], now: number, mine: MyEvent[] = [], tz = 'America/New_York', look?: CalLook): WantedEvent[] {
  const out: WantedEvent[] = [];
  for (const c of contacts) {
    const k = tagKind(c.tag);
    if (c.callAt == null || c.callAt < now - 2 * 3_600_000 || (k !== 'scheduled' && k !== 'callback')) continue;
    const kind = k === 'scheduled' ? 'appt' : 'callback';
    const email = kind === 'appt' ? c.email?.trim() : undefined;   // prep notes on the event (George, 2026-11-27), never on a client's invite
    // painted its own color on the Appointments calendar: same color in Google Calendar
    const col = look?.events?.[(kind === 'appt' ? 'a' : 'c') + c.id];
    out.push({ ...eventFor(c, kind, c.callAt, { email, note: eventNote(c, now, !!email), mins: eventMins(c, kind) }), uid: `${c.id}:${kind}`, contactId: c.id, ...(col && GOOGLE_COLOR[col] ? { colorId: GOOGLE_COLOR[col] } : {}) });
  }
  for (const o of occurrencesBetween(mine, now - 2 * 3_600_000, now + 35 * 86_400_000, tz))
    out.push({ kind: 'callback' as const, title: o.title, start: o.start, end: o.start + o.mins * 60_000, description: o.note ?? '', location: '', guests: o.guests ?? [],
      uid: `mine:${o.id}`, contactId: '',
      ...(o.allDay ? { allDay: true, day: new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(o.start) } : {}),
      ...(o.alerts && !o.allDay ? { alerts: o.alerts } : {}), ...(o.color && GOOGLE_COLOR[o.color] ? { colorId: GOOGLE_COLOR[o.color] } : {}), ...(o.meet ? { meet: true } : {}) });
  return out;
}

export function useGoogleCalendar(agent: string, contacts: Contact[], tz: string, ready: boolean,
  apply: (changed: Contact[], message: string) => void,
  /** Presentations the sync moved to the contact named on the call: what they taught us moves too (George, 2026-12-05). */
  onMeetMoved?: (moved: { eventId: string; contact: { id: string; n: string; p: string }; from: { phone: string; at: number }; note?: string }[]) => void) {
  const movedRef = useRef(onMeetMoved); movedRef.current = onMeetMoved;
  const mine = useMyEvents(agent);
  const mineRef = useRef(mine.events); mineRef.current = mine.events;
  const lookRef = useRef(mine.look); lookRef.current = mine.look;
  const mineReady = useRef(mine.ready); mineReady.current = mine.ready;
  const readyRef = useRef(ready); readyRef.current = ready;
  const [st, setSt] = useState<CalState>({ status: LIVE ? 'checking' : 'off' });
  const latest = useRef(contacts); latest.current = contacts;
  const busy = useRef(false);
  const again = useRef(false);   // a change that came in while a sync was running: sync once more right after
  const syncRef = useRef<() => Promise<void>>(async () => undefined);

  const sync = useCallback(async () => {
    // never before the contacts have loaded: an empty list would take every appointment off the calendar
    if (!LIVE || !readyRef.current || !mineReady.current) return;
    if (busy.current) { again.current = true; return; }   // was dropped before, so a move could wait 5 minutes (George, 2026-12-02)
    busy.current = true;
    try {
      for (let round = 0; round < 10; round++) {
        const events = wantedEvents(latest.current, Date.now(), mineRef.current, tz, lookRef.current);
        // what this request told Google about each booking: an answer is only applied to the same booking (Codex review)
        const sent = new Map<string, SentBooking>(events.filter(e => e.contactId).map(e => [e.uid, { kind: e.kind, start: e.start, end: e.end }]));
        const j = await call('/api/calendar/sync', { method: 'POST', body: JSON.stringify({ agent, events }) });
        if (j.error) { setSt(s => ({ ...s, status: 'error', error: j.error })); break; }
        if (!j.connected) { setSt({ status: j.reconnect ? 'reconnect' : 'off' }); break; }
        // Meet links Google made for the agent's own events: keep them on the event so Dispatch can show "Join"
        for (const [uid, link] of Object.entries((j.links ?? {}) as Record<string, string>)) {
          const id = uid.replace(/^mine:/, '').split('@')[0];
          if (uid.startsWith('mine:') && mineRef.current.some(e => e.id === id && e.meetLink !== link)) mine.update(id, { meetLink: link });
        }
        const moves = (j.moves ?? []) as Move[];
        if (moves.length) {
          // read the contacts as they are now, after the request: anything changed here meanwhile is left alone, and
          // the next sync sends Dispatch's newer version to Google instead
          const byId = new Map(latest.current.map(c => [c.id, c]));
          const changed = moves.flatMap(m => {
            const c = byId.get(m.contactId); if (!c) return [];
            const s1 = (m.uid && sent.get(m.uid)) || sent.get(`${m.contactId}:${m.kind ?? 'appt'}`) || (m.kind ? undefined : sent.get(`${m.contactId}:callback`));
            const next = googleChange(c, m, s1, Date.now(), tz);
            return next ? [next] : [];
          });
          if (changed.length) apply(changed, `${changed.length} booking${changed.length === 1 ? '' : 's'} changed in Google Calendar.`);
          if (changed.length < moves.length) again.current = true;   // send Dispatch's newer version right away
        }
        setSt(s => ({ ...s, status: 'connected', error: undefined, lastSync: Date.now(), ...(Array.isArray(j.others) ? { others: j.others as OtherEvent[] } : {}) }));
        if (!j.more) break;
      }
    } catch (e) { setSt(s => ({ ...s, status: 'error', error: (e as Error).message })); }
    finally { busy.current = false; if (again.current) { again.current = false; setTimeout(() => void syncRef.current(), 500); } }
  }, [agent, apply, tz]);
  syncRef.current = sync;

  // back from Google's permission screen: save the long-term sign-in, then sync
  useEffect(() => {
    if (!LIVE) return;
    let live = true;
    (async () => {
      let back = false; try { back = sessionStorage.getItem('dispatch-cal-connect') === '1'; sessionStorage.removeItem('dispatch-cal-connect'); } catch { /* */ }
      if (back) {
        const { data } = await db().auth.getSession();
        const j = await call('/api/calendar/connect', { method: 'POST', body: JSON.stringify({ refreshToken: data.session?.provider_refresh_token, email: data.session?.user.email }) });
        if (j.error && live) setSt({ status: 'error', error: j.error });
      }
      const j = await call(`/api/calendar/connect?agent=${encodeURIComponent(agent)}`);
      if (!live) return;
      if (j.connected) { setSt({ status: 'connected', email: j.email }); void sync(); }
      else if (!j.setup && !j.error && j.keys === false) setSt({ status: 'error', error: 'Google keys are missing in Vercel (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).' });
      else setSt({ status: j.setup || j.error ? 'error' : 'off', error: j.setup ?? j.error });
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent]);

  // a few seconds after appointments change, and every 5 minutes
  const sig = wantedEvents(contacts, 0).map(e => `${e.uid}@${e.start}-${e.end}`).join('|') + JSON.stringify(mine.events) + JSON.stringify(mine.look.events ?? {});
  // also while the last sync failed (network, Google, database): it tries again by itself (Codex review 2026-12-21)
  const auto = st.status === 'connected' || st.status === 'error';
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => void sync(), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ready, mine.ready, auto]);
  // moves made in Google Calendar: checked every minute while Dispatch is on screen, and as soon as you come back to
  // it (George, 2026-12-02: "if I move an appointment ... and vice versa"); every 5 minutes in the background
  useEffect(() => {
    if (!auto) return;
    let last = Date.now();
    const tick = () => { const gap = document.hidden ? 5 * 60_000 : 60_000; if (Date.now() - last >= gap - 1000) { last = Date.now(); void sync(); } };
    const t = setInterval(tick, 60_000);
    const back = () => { if (!document.hidden && Date.now() - last > 10_000) { last = Date.now(); void sync(); } };
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [auto, sync]);

  // Meet presentations: on the agent's own screen, a minute after connecting and every 15 minutes, read new Meet
  // transcripts on the calendar into presentation coaching (app/api/meet/sync). Only contacts with an appointment history are sent.
  const [meet, setMeet] = useState<MeetState>({ status: 'idle' });
  const meetBusy = useRef(false);
  // The first run on a screen goes back a year, so every past transcript is read (George, 2026-11-27); after that, 14 days.
  const meetSync = useCallback(async (manual = false) => {
    if (!LIVE || meetBusy.current || !readyRef.current || (!manual && signedInAs() !== agent)) return;
    meetBusy.current = true;
    const flag = `dispatch-meet-backfill-v2-${agent}`;
    let back = false; try { back = !localStorage.getItem(flag); } catch { /* */ }
    try {
      const people = latest.current.filter(c => c.phone).map(c => ({ id: c.id, n: `${c.first} ${c.last}`.trim(), p: c.phone }));
      let total = 0;
      setMeet(m => ({ ...m, status: 'busy' }));
      for (let round = 0; round < (back ? 60 : 5); round++) {
        const j = await call('/api/meet/sync', { method: 'POST', body: JSON.stringify({ agent, people, days: back ? 365 : 14 }) });
        if (j.error) { setMeet({ status: 'error', error: j.error }); return; }
        if (j.reconnect) { setMeet({ status: 'reconnect' }); return; }
        total += j.saved ?? 0;
        if (j.moved?.length) movedRef.current?.(j.moved);
        setMeet({ status: j.more ? 'busy' : 'idle', saved: total, at: Date.now(), found: j.found, waiting: j.waiting, done: j.done, skipped: j.skipped ?? [], unmatched: j.unmatched ?? [] });
        if (!j.more) { if (back) try { localStorage.setItem(flag, String(Date.now())); } catch { /* */ } break; }
      }
    } catch (e) { setMeet({ status: 'error', error: (e as Error).message }); }
    finally { meetBusy.current = false; setMeet(m => (m.status === 'busy' ? { ...m, status: 'idle' } : m)); }
  }, [agent]);
  /** Says which contact a Meet event is for (or that it isn't a presentation), then reads it. */
  const meetAssign = useCallback(async (eventId: string, contact: { id: string; n: string; p: string } | 'skip', _from?: { phone: string; at: number }) => {
    const j = await call('/api/meet/sync', { method: 'POST', body: JSON.stringify({ agent, people: [], assign: { eventId, contact } }) });
    if (j.error) { setMeet(m => ({ ...m, status: 'error', error: j.error })); return; }
    setMeet(m => ({ ...m, unmatched: (m.unmatched ?? []).filter(u => u.eventId !== eventId) }));
    if (contact !== 'skip') void meetSync(true);
  }, [agent, meetSync]);
  useEffect(() => {
    if (st.status !== 'connected') return;
    const first = setTimeout(() => void meetSync(), 15_000);
    const t = setInterval(() => void meetSync(), 15 * 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [st.status, meetSync]);

  const disconnect = useCallback(async () => { await call('/api/calendar/connect', { method: 'POST', body: JSON.stringify({ disconnect: true }) }); setSt({ status: 'off' }); }, []);
  return { ...st, sync, disconnect, meet, meetSync, meetAssign };
}
export type GoogleCal = ReturnType<typeof useGoogleCalendar>;
