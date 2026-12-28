'use client';
// The pilot's screen state (T-030). It sits above the pages so Production, Home and Today read one queue. It loads only on
// George's own screen, and everything is dropped the moment he uses View as, signs out or loses access. Nothing is kept in
// the browser. The rules for saving, retrying and dropping are in src/productionPilot/session.ts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PILOT_AGENT } from '../../src/productionPilot/access';
import { PILOT_BUILD, pilotSend, type Send } from '../../src/productionPilot/client';
import type { Loaded } from '../../src/productionPilot/service';
import { createSession, type Session, type View } from '../../src/productionPilot/session';
import { buildPilot, summarize, type Filter, type Pilot, type Summary } from '../../src/productionPilot/view';

export type From = 'today' | 'home';
export interface Look { filter: Filter | 'done'; person: string | null; item: string | null; /** Another side panel is open, so the page keeps its edge clear. */ side: boolean }
export interface PilotDesk extends Pick<Session, 'save' | 'undo' | 'restore' | 'preview' | 'backup'> {
  /** This is George's own screen and the server said yes, or it is still his and the server can't be reached. Every way in (menu, Home, Today, page) waits for this. */
  open: boolean; state: View['state']; busy: boolean; note: string | null;
  data: Loaded | null; pilot: Pilot | null; summary: Summary | null; now: number;
  look: Look; setLook: (x: Partial<Look>) => void; from: From | null; go: (x: Partial<Look>, from: From) => void; back: () => void; leave: () => void;
  refresh: () => Promise<void>;
}
const START: Look = { filter: 'todo', person: null, item: null, side: false };

export function usePilot(p: { agent: string; selfId: string; isAdmin: boolean; clock: number; tz: string; goTo: (page: 'production' | From) => void; build?: boolean; send?: Send }): PilotDesk {
  const { tz, clock, build = PILOT_BUILD, send = pilotSend } = p, want = build && p.isAdmin && p.selfId === PILOT_AGENT && p.agent === PILOT_AGENT;
  const [, redraw] = useState(0), [session] = useState(() => createSession({ send, onChange: () => redraw(n => n + 1) }));
  const [look, setLook0] = useState<Look>(START), [from, setFrom] = useState<From | null>(null);

  // before anything is painted, so another person's screen never shows a frame of this
  useLayoutEffect(() => {
    setLook0(START); setFrom(null);
    if (!want) { session.stop(); return; }
    void session.start();
    const seen = () => { if (!document.hidden && !session.view.busy) void session.refresh(); };   // another device may have saved since
    document.addEventListener('visibilitychange', seen); window.addEventListener('focus', seen);
    return () => { session.stop(); document.removeEventListener('visibilitychange', seen); window.removeEventListener('focus', seen); };
  }, [want, session]);

  // a link from Home or Today adds one browser step, so Back on a phone returns there too
  const goTo = useRef(p.goTo), trip = useRef<{ from: From; pushed: boolean } | null>(null);
  goTo.current = p.goTo;
  const setLook = useCallback((x: Partial<Look>) => setLook0(l => ({ ...l, ...x })), []);
  const leave = useCallback(() => { trip.current = null; setFrom(null); }, []);
  const go = useCallback<PilotDesk['go']>((x, f) => { let pushed = false; try { window.history.pushState({ pilot: true }, ''); pushed = true; } catch { /* a locked-down frame */ } setLook0({ ...START, ...x }); goTo.current('production'); trip.current = { from: f, pushed }; setFrom(f); }, []);
  const home = useCallback(() => { const t = trip.current; if (!t) return; leave(); setLook0(START); goTo.current(t.from); }, [leave]);
  const back = useCallback(() => { if (trip.current?.pushed) window.history.back(); else home(); }, [home]);
  useEffect(() => { if (!want) return; window.addEventListener('popstate', home); return () => window.removeEventListener('popstate', home); }, [want, home]);

  const { view } = session, minute = Math.floor(clock / 60_000) * 60_000, data = want ? view.data : null, state = want ? view.state : 'off';
  const pilot = useMemo(() => (data ? buildPilot({ doc: data.doc, facts: data.facts, unreadable: data.unreadable, now: minute, tz }) : null), [data, minute, tz]);
  const summary = useMemo(() => (pilot ? summarize(pilot) : null), [pilot]);
  const { save, undo, restore, preview, backup, refresh } = session;
  return { open: state === 'ready' || state === 'failed', state, busy: view.busy, note: view.note, data, pilot, summary, now: minute, look, setLook, from, go, back, leave, refresh, preview, save, undo, backup, restore };
}

/** Reads the newest version when Production is opened, and again once a changed sale has finished saving in Results. */
export function usePilotFresh(desk: PilotDesk, x: { onPage: boolean; sales: unknown; saving: boolean }) {
  const { refresh, open } = desk, was = useRef(x.sales), { onPage, sales, saving } = x;
  useEffect(() => { if (onPage) void refresh(); }, [onPage, refresh]);
  useEffect(() => {
    if (!open) { was.current = sales; return; }
    if (was.current === sales || saving) return;
    const t = setTimeout(() => { was.current = sales; void refresh(); }, 1500);   // the save starts a moment after the change. If it is still going then, this runs again when it ends
    return () => clearTimeout(t);
  }, [open, sales, saving, refresh]);
}
