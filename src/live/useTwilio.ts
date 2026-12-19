'use client';
// Calling inside Dispatch through Twilio (George, 2026-11-27). The browser is the phone: it gets a pass from
// /api/twilio/token, then places and takes calls. Only for agents with "Call through Dispatch" on in Settings.
import { dialProblem } from '../twilio/dialCheck';
import { callErrorText } from '../twilio/errorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from './supabase';
import { startRingback, fillRing, QUIET_LEVEL } from './ringback';
import { AMD_WAIT_SECS, AGENT_SPOKE_SECS, SPEAKING, SPEECH_SLICE_MS, hangsUpOn, spokeSecs } from '../twilio/amd';

type TwCall = {
  accept: () => void; reject: () => void; disconnect: () => void; mute: (m?: boolean) => void; isMuted: () => boolean;
  sendDigits: (d: string) => void; on: (ev: string, fn: (...a: unknown[]) => void) => void;
  parameters?: Record<string, string>; customParameters?: Map<string, string>;
};
type TwDevice = {
  register: () => Promise<void>; connect: (o: { params: Record<string, string> }) => Promise<TwCall>; destroy: () => void;
  updateToken: (t: string) => void; on: (ev: string, fn: (...a: unknown[]) => void) => void; state?: string;
};

export type TwStatus = 'off' | 'loading' | 'ready' | 'error';
export interface TwState { status: TwStatus; error: string; live: null | { phone: string; state: 'connecting' | 'ringing' | 'open'; muted: boolean; incoming: boolean; cell?: boolean; machine?: boolean };
  incoming: null | { phone: string } }

async function getToken(): Promise<string> {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/twilio/token', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
  const j = await r.json().catch(() => ({})) as { token?: string; error?: string };
  if (!r.ok || !j.token) throw new Error(j.error ?? `Could not start calling (${r.status})`);
  return j.token;
}

/** How a call ended, for auto-dial: did anyone pick up, did the agent hang up, and was it a voicemail machine. */
/** talk: seconds from the answer to the hang-up (0 if never answered). */
/** failed: the call ended within a few seconds without ringing or being answered, so it never really went out
 *  (George, 2026-12-14: Jovanni's auto-dial raced through his whole list marking every contact dialed). */
export interface CallEnd { answered: boolean; byMe: boolean; machine: boolean; auto: boolean; talk?: number; failed?: boolean;
  /** the phone company refused this number (Telnyx network_blocked and the like): calling itself works (Bradley, 2026-12-17) */
  blocked?: boolean }

/** onEnded: the call hung up (either side), so the screen can stop the timer and log it. */
/** onMachine: an auto-dial call reached a voicemail machine (Twilio's background check, a few seconds in). */
/** cell: ring the agent's own phone for outgoing calls instead of the computer (George, 2026-11-27). */
export function useTwilio(on: boolean, onEnded: (end?: CallEnd) => void, cell = false, onMachine?: () => void, agent = '') {
  const [st, setSt] = useState<TwState>({ status: 'off', error: '', live: null, incoming: null });
  const dev = useRef<TwDevice | null>(null);
  const call = useRef<TwCall | null>(null);
  const ring = useRef<TwCall | null>(null);
  const ended = useRef(onEnded); ended.current = onEnded;
  const machineCb = useRef(onMachine); machineCb.current = onMachine;
  /** this call: was it answered, did the agent hang up, auto-dial's reference for the voicemail check */
  const info = useRef({ answered: false, byMe: false, machine: false, ref: '' });
  /** how long the agent has been talking on this call (volume samples above a speaking level): once the agent talks,
   *  auto-dial never hangs up on its own (George, 2026-12-02: a call screener's ringback was taken for a voicemail beep) */
  const spoke = useRef(new Set<number>());   // the quarter seconds the agent was talking
  const answeredAt = useRef(0);   // when the contact picked up, for the talk time auto-dial reads
  /** how loud each side is right now (0 to 1), for the sound bars: i = the agent's mic, o = the contact */
  const level = useRef({ i: 0, o: 0 });
  const bridge = useRef<string | null>(null);   // the call to the agent's cell, while it lasts

  /** Auto-dial: look for Twilio's voicemail answer after pick-up. Twilio answers once the greeting has ended, so this
   *  waits a little longer than Twilio may listen. Only a greeting ending in a beep hangs up (not a call screener). */
  const listenForMachine = async (c: TwCall, ref: string) => {
    for (let k = 0; k < AMD_WAIT_SECS + 6 && call.current === c; k++) {
      await new Promise(r => setTimeout(r, 1000));
      if (call.current !== c) return;
      const { data } = await db().from('quo_events').select('payload').eq('id', `call.amd:${ref}`).limit(1);
      const by = (data?.[0] as { payload?: { answeredBy?: string } } | undefined)?.payload?.answeredBy;
      if (!by) continue;
      if (spokeSecs(spoke.current) >= AGENT_SPOKE_SECS) return;   // the agent is talking to someone (a screener, then the person)
      if (hangsUpOn(by) && call.current === c) {
        info.current.machine = true;
        setSt(s => (s.live ? { ...s, live: { ...s.live, machine: true } } : s));
        machineCb.current?.();
      }
      return;
    }
  };

  const watch = useCallback((c: TwCall, phone: string, incoming: boolean, ref = '') => {
    call.current = c;
    info.current = { answered: incoming, byMe: false, machine: false, ref }; spoke.current = new Set(); answeredAt.current = incoming ? Date.now() : 0;
    setSt(s => ({ ...s, live: { phone, state: incoming ? 'open' : 'connecting', muted: false, incoming }, incoming: null }));
    c.on('ringing', () => setSt(s => (s.live ? { ...s, live: { ...s.live, state: 'ringing' } } : s)));
    // Dispatch's own ring while an outgoing call rings and the line is quiet (fillRing in ringback.ts)
    let ringOff: (() => void) | null = null; let loudAt = Date.now();
    const endRing = () => { ringOff?.(); ringOff = null; if (ringTick) { clearInterval(ringTick); ringTick = null; } };
    let ringTick: ReturnType<typeof setInterval> | null = incoming ? null : setInterval(() => {
      if (call.current !== c || info.current.answered) { endRing(); return; }
      const quiet = Date.now() - loudAt;
      if (fillRing(quiet)) { if (!ringOff) ringOff = startRingback(); }
      else if (ringOff) { ringOff(); ringOff = null; }
    }, 250);
    c.on('accept', () => {
      endRing();
      info.current.answered = true; answeredAt.current = Date.now();
      setSt(s => (s.live ? { ...s, live: { ...s.live, state: 'open' } } : s));
      if (ref) void listenForMachine(c, ref);
    });
    c.on('volume', (i, o) => { level.current = { i: Number(i) || 0, o: Number(o) || 0 }; if (level.current.o > QUIET_LEVEL) loudAt = Date.now(); if (info.current.answered && level.current.i > SPEAKING) spoke.current.add(Math.floor(Date.now() / SPEECH_SLICE_MS)); });
    c.on('mute', (m) => setSt(s => (s.live ? { ...s, live: { ...s.live, muted: !!m } } : s)));
    const done = () => { endRing(); if (call.current !== c) return; call.current = null; level.current = { i: 0, o: 0 }; setSt(s => ({ ...s, live: null }));
      const n = info.current; ended.current({ answered: n.answered, byMe: n.byMe, machine: n.machine, auto: !!n.ref, talk: n.answered && answeredAt.current ? (Date.now() - answeredAt.current) / 1000 : 0 }); };
    c.on('disconnect', done); c.on('cancel', done); c.on('reject', done);
    c.on('error', (e) => { setSt(s => ({ ...s, error: callErrorText(e, 'Call failed') })); done(); });
  }, []);

  useEffect(() => {
    if (!on) return;
    let stop = false;
    setSt(s => ({ ...s, status: 'loading', error: '' }));
    (async () => {
      try {
        const token = await getToken();
        const { Device } = await import('@twilio/voice-sdk');
        if (stop) return;
        const d = new Device(token, { codecPreferences: ['opus', 'pcmu'] as never, closeProtection: 'A call is going. Leave Dispatch and hang up?', allowIncomingWhileBusy: true } as never) as unknown as TwDevice;
        dev.current = d;
        // Dispatch plays its own incoming ring, which agents can turn off (George, 2026-12-19), so Twilio's stays quiet
        try { (d as unknown as { audio?: { incoming?: (on: boolean) => void } }).audio?.incoming?.(false); } catch { /* older SDK */ }
        d.on('tokenWillExpire', async () => { try { d.updateToken(await getToken()); } catch { /* the next call asks again */ } });
        // a dropped connection (31000 and friends): say so plainly and reconnect by itself (George, 2026-11-28)
        let retry: ReturnType<typeof setTimeout> | null = null;
        d.on('error', (e) => {
          setSt(s => ({ ...s, error: callErrorText(e) }));
          if (retry) clearTimeout(retry);
          retry = setTimeout(() => { if (!stop && dev.current === d && d.state !== 'registered' && !call.current) d.register().catch(() => {}); }, 3000);
        });
        d.on('registered', () => setSt(s => ({ ...s, error: '' })));
        d.on('incoming', (c) => {
          const tc = c as TwCall;
          const from = tc.parameters?.From ?? '';
          // on a call or dialing, it still rings with Answer, like a real phone's call waiting (George, 2026-12-19)
          if (ring.current) { tc.reject(); return; }   // a second caller while one is already ringing: voicemail
          ring.current = tc;
          setSt(s => ({ ...s, incoming: { phone: from } }));
          const gone = () => { if (ring.current === tc) { ring.current = null; setSt(s => ({ ...s, incoming: null })); } };
          tc.on('cancel', gone); tc.on('disconnect', gone); tc.on('reject', gone);
        });
        await d.register();
        if (!stop) setSt(s => ({ ...s, status: 'ready' }));
      } catch (e) { if (!stop) setSt(s => ({ ...s, status: 'error', error: callErrorText(e, 'Dispatch calling is unavailable right now') })); }
    })();
    return () => { stop = true; dev.current?.destroy(); dev.current = null; call.current = null; setSt({ status: 'off', error: '', live: null, incoming: null }); };
  }, [on]);

  /** Calls a number. Returns false when calling isn't ready (the screen falls back to the phone app). */
  const start = useCallback(async (to: string, name = '', auto = false): Promise<boolean | null> => {
    const bad = dialProblem(to);
    if (bad) { setSt(s => ({ ...s, error: bad })); return null; }   // null: not called, and not the phone app either
    if (cell) {
      if (bridge.current || call.current) return false;
      try {
        const { data } = await db().auth.getSession();
        const r = await fetch('/api/twilio/bridge', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify({ to, name }) });
        const j = await r.json().catch(() => ({})) as { sid?: string; error?: string };
        if (!r.ok || !j.sid) { setSt(s => ({ ...s, error: j.error ?? `Could not ring your cell (${r.status})` })); return false; }
        bridge.current = j.sid;
        setSt(s => ({ ...s, error: '', live: { phone: to, state: 'ringing', muted: false, incoming: false, cell: true } }));
        return true;
      } catch (e) { setSt(s => ({ ...s, error: callErrorText(e, 'Could not ring your cell') })); return false; }
    }
    const d = dev.current; if (!d || call.current) return false;
    const ref = auto ? `${agent || 'a'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` : '';
    setSt(s => (s.error ? { ...s, error: '' } : s));
    try { watch(await d.connect({ params: auto ? { To: to, Auto: '1', Ref: ref } : { To: to } }), to, false, ref); return true; }
    catch (e) { setSt(s => ({ ...s, error: callErrorText(e) })); return false; }
  }, [watch, cell, agent]);
  const hangup = useCallback(() => {
    const sid = bridge.current;
    if (sid) {
      bridge.current = null; setSt(s => ({ ...s, live: null }));
      void db().auth.getSession().then(({ data }) => fetch('/api/twilio/bridge', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify({ hangup: sid }) })).catch(() => {});
      return;
    }
    if (call.current) info.current.byMe = true;
    call.current?.disconnect();
  }, []);
  const mute = useCallback(() => { const c = call.current; if (c) c.mute(!c.isMuted()); }, []);
  const digits = useCallback((k: string) => { call.current?.sendDigits(k); }, []);
  /** Answers the ringing call. A call already going (or still ringing out) is hung up first, like a real phone. */
  const answer = useCallback(async () => {
    const c = ring.current; if (!c) return;
    const old = call.current;
    if (old) {
      info.current.byMe = true; old.disconnect();
      for (let k = 0; k < 30 && call.current === old; k++) await new Promise(r => setTimeout(r, 50));   // its end gets logged first
    }
    if (ring.current !== c) return;   // the caller gave up meanwhile
    ring.current = null; c.accept(); watch(c, c.parameters?.From ?? '', true);
  }, [watch]);
  const decline = useCallback(() => { const c = ring.current; ring.current = null; c?.reject(); setSt(s => ({ ...s, incoming: null })); }, []);
  return { ...st, level, ready: st.status === 'ready', onCall: () => !!call.current || !!bridge.current, start, hangup, mute, digits, answer, decline };
}
