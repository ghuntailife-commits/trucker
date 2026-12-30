'use client';
// Calling inside Dispatch through Telnyx, the backup to Twilio (George, 2026-11-28). Same shape as useTwilio, so the
// screen doesn't care which one is on (Settings > Calling & texting > Calls go through). The browser is the phone: it
// signs in to Telnyx with a pass from /api/telnyx/token, then places and takes calls. Dispatch's server picks the
// local number and records (see app/api/telnyx/events). Not here yet: ring my cell, and the live sound bars.
import { dialProblem } from '../twilio/dialCheck';
import { callErrorText } from '../twilio/errorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { applySpeaker, onSpeaker, micId } from './audioDevice';
import { db } from './supabase';
import type { CallEnd, TwState } from './useTwilio';

type TxCall = {
  id: string; state: string; cause?: string; causeCode?: number; sipCode?: number; sipReason?: string; direction: string; options: { remoteCallerNumber?: string; destinationNumber?: string };
  answer: () => Promise<void>; hangup: () => Promise<void>; muteAudio: () => void; unmuteAudio: () => void; dtmf: (d: string) => void;
};
type TxClient = {
  connect: () => Promise<void>; disconnect: () => Promise<void>; newCall: (o: Record<string, unknown>) => TxCall;
  on: (ev: string, fn: (...a: unknown[]) => void) => void; remoteElement?: unknown;
};

async function getToken(): Promise<string> {
  const { data } = await db().auth.getSession();
  const r = await fetch('/api/telnyx/token', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
  const j = await r.json().catch(() => ({})) as { token?: string; error?: string };
  if (!r.ok || !j.token) throw new Error(j.error ?? `Could not start calling (${r.status})`);
  return j.token;
}

import { startRingback } from './ringback';

/** An unanswered call is ended by the screen after this long, in case the server's 30 second limit never arrives. */
export const RING_LIMIT_MS = 35_000;
/** Auto-dial's screen-side limit: the server gives up at 20 s (AUTO_RING_SECS), this is the safety net. */
export const AUTO_RING_LIMIT_MS = 25_000;

const ENDED = new Set(['hangup', 'destroy', 'purge']);
const b64 = (s: string) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s).toString('base64'));

/** The phone company turned the call away for this number (blocked, rejected, not in service), as opposed to a dropped connection. */
export function carrierRefused(c: { cause?: string; sipCode?: number }): boolean {
  if (/BLOCK|REJECT|UNALLOCATED|NO_ROUTE|INVALID_NUMBER|BARRED|NUMBER_CHANGED|INCOMPATIBLE_DESTINATION/i.test(c.cause ?? '')) return true;
  return [403, 404, 410, 484, 485, 488, 600, 603, 604, 606, 607, 608].includes(Number(c.sipCode));
}

/** A call that ends this fast without ringing never went out (a real no-answer rings about 20 seconds). */
const FAIL_MS = 4000;

export function useTelnyx(on: boolean, onEnded: (end?: CallEnd) => void, onMachine?: () => void, agent = '') {
  const [st, setSt] = useState<TwState>({ status: 'off', error: '', live: null, incoming: null });
  const cli = useRef<TxClient | null>(null);
  const call = useRef<TxCall | null>(null);
  const ring = useRef<TxCall | null>(null);
  const muted = useRef(false);
  // signs in to Telnyx again, so a call that didn't go out doesn't need a page reload (Bradley, 2026-12-17)
  const reconnect = useRef<() => void>(() => {});
  const ended = useRef(onEnded); ended.current = onEnded;
  const machineCb = useRef(onMachine); machineCb.current = onMachine;
  const info = useRef({ answered: false, byMe: false, machine: false, ref: '', at: 0, rang: false, mic: '' });
  const level = useRef({ i: 0, o: 0 });
  // Dispatch's own ring until the contact picks up (the server turns the phone company's ring off)
  const ringStop = useRef<(() => void) | null>(null);
  // calls sent to voicemail: Telnyx can still report them ringing for a moment, which brought the card back (George, 2026-12-01)
  const declined = useRef(new Set<string>());
  // the call's own sound stays off until the contact picks up, so only Dispatch's ring is heard (George, 2026-11-30:
  // the phone company's ring still came through and mixed with ours)
  const audioEl = useRef<HTMLAudioElement | null>(null);
  // safety net (George, 2026-11-30): the server ends an unanswered call at 30 seconds; if that never reaches the screen, the screen ends it itself
  const ringLimit = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRing = () => { ringStop.current?.(); ringStop.current = null; if (audioEl.current) audioEl.current.muted = false;
    if (ringLimit.current) { clearTimeout(ringLimit.current); ringLimit.current = null; } };

  /** Auto-dial: look for Telnyx's voicemail answer (a greeting that ends in a beep) for about 75 seconds after pick-up.
   *  A first 'human' guess doesn't stop the watch: a long greeting can still end in a beep (George, 2026-12-01). */
  const listenForMachine = async (c: TxCall, ref: string) => {
    for (let k = 0; k < 75 && call.current === c; k++) {
      await new Promise(r => setTimeout(r, 1000));
      if (call.current !== c) return;
      const { data } = await db().from('quo_events').select('payload').eq('id', `call.amd:${ref}`).limit(1);
      const by = (data?.[0] as { payload?: { answeredBy?: string } } | undefined)?.payload?.answeredBy;
      if (!by || !/^(machine|fax)/.test(by)) continue;
      if (call.current === c) {
        info.current.machine = true;
        setSt(s => (s.live ? { ...s, live: { ...s.live, machine: true } } : s));
        machineCb.current?.();
      }
      return;
    }
  };

  /** Follows one call's state changes (Telnyx reports them all through one notification). */
  const update = useCallback((c: TxCall) => {
    if (c === ring.current) {
      if (ENDED.has(c.state)) { ring.current = null; setSt(s => ({ ...s, incoming: null })); }
      return;
    }
    if (c !== call.current) {
      // a new incoming call
      if (c.direction === 'inbound' && !ENDED.has(c.state) && !declined.current.has(c.id)) {
        // on a call or dialing, it still rings with Answer, like a real phone's call waiting (George, 2026-12-19)
        if (ring.current) { void c.hangup().catch(() => {}); return; }   // a second caller while one is already ringing: voicemail
        ring.current = c;
        setSt(s => ({ ...s, incoming: { phone: c.options.remoteCallerNumber ?? '' } }));
      }
      return;
    }
    if (ENDED.has(c.state)) {
      stopRing();
      call.current = null; muted.current = false;
      setSt(s => ({ ...s, live: null }));
      const n = info.current;
      const quick = !n.answered && !n.byMe && !n.rang && Date.now() - n.at < FAIL_MS;
      // Telnyx said why: the phone company refused this one number, so the connection is fine and reloading won't help
      // (Bradley, 2026-12-17: network_blocked on 5 of ~60 calls, from numbers that worked on other calls)
      // no microphone, no call: signing in again won't help, so the banner keeps saying what to fix. However long the
      // browser's question was left open, the call never reached Telnyx (Tyreeque, 2026-12-30)
      const mic = !n.answered && !n.byMe ? n.mic : '';
      const blocked = quick && !mic && carrierRefused(c);
      const failed = !!mic || (quick && !blocked);
      if (quick) console.info('Dispatch calling: call ended before ringing', c.cause, c.causeCode, c.sipCode, c.sipReason);
      if (failed && !mic) { setSt(s => ({ ...s, error: 'The call didn’t go out. Reconnecting Dispatch calling: try one call in a few seconds.' })); reconnect.current(); }
      ended.current({ answered: n.answered, byMe: n.byMe, machine: n.machine, auto: !!n.ref, failed, blocked, ...(mic ? { mic } : {}) });
      return;
    }
    if (c.state === 'active') {
      stopRing();
      setSt(s => (s.error ? { ...s, error: '' } : s));   // a call connected, so calling works again
      if (!info.current.answered) { info.current.answered = true; if (info.current.ref) void listenForMachine(c, info.current.ref); }
      setSt(s => (s.live ? { ...s, live: { ...s.live, state: 'open' } } : s));
    } else if (c.state === 'ringing' || c.state === 'early') {
      info.current.rang = true;
      setSt(s => (s.live && s.live.state !== 'open' ? { ...s, live: { ...s.live, state: 'ringing' } } : s));
    }
  }, []);

  useEffect(() => {
    if (!on) return;
    let stop = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    // the contact's voice plays here
    const audio = document.createElement('audio');
    audio.autoplay = true; audio.id = 'dispatch-telnyx-audio'; document.body.appendChild(audio); audioEl.current = audio;
    // the agent's headset, if they picked one (George, 2026-12-01)
    applySpeaker(audio); const offSpk = onSpeaker(id => applySpeaker(audio, id));
    setSt(s => ({ ...s, status: 'loading', error: '' }));
    const start = async () => {
      try {
        const token = await getToken();
        const { TelnyxRTC } = await import('@telnyx/webrtc');
        if (stop) return;
        const c = new TelnyxRTC({ login_token: token }) as unknown as TxClient;
        c.remoteElement = audio;
        cli.current = c;
        c.on('telnyx.ready', () => { if (!stop) setSt(s => ({ ...s, status: 'ready', error: '' })); });
        // Telnyx wraps the real problem: { error, sessionId }. Most are a dropped connection the SDK fixes itself, so
        // say what happened and clear it once calling works again (Jovani, 2026-12-12: a stuck "had a problem" banner).
        c.on('telnyx.error', (e) => { if (!stop) {
          const mic = micProblem(e); if (mic && call.current) info.current.mic = mic.short;   // comes just before that call's end
          setSt(s => ({ ...s, error: telnyxErrorText(e) })); reportTelnyx(e); } });
        // a dropped connection: say so and sign in again by itself, between calls
        c.on('telnyx.socket.close', () => {
          if (stop || cli.current !== c) return;
          setSt(s => ({ ...s, error: 'Lost the connection to Telnyx. Reconnecting…' }));
          if (retry) clearTimeout(retry);
          retry = setTimeout(() => { if (!stop && cli.current === c && !call.current) { cli.current = null; void start(); } }, 3000);
        });
        c.on('telnyx.notification', (n) => {
          const note = n as { type?: string; call?: TxCall };
          if (note.type === 'callUpdate' && note.call) update(note.call);
        });
        await c.connect();
      } catch (e) { if (!stop) setSt(s => ({ ...s, status: 'error', error: callErrorText(e, 'Dispatch calling is unavailable right now') })); }
    };
    reconnect.current = () => {
      if (stop || call.current) return;
      const old = cli.current; cli.current = null; setSt(s => ({ ...s, status: 'loading' }));
      if (retry) clearTimeout(retry);
      void old?.disconnect().catch(() => {});
      retry = setTimeout(() => { if (!stop && !cli.current) void start(); }, 500);
    };
    void start();
    return () => {
      reconnect.current = () => {};
      stop = true; if (retry) clearTimeout(retry); stopRing();
      void cli.current?.disconnect().catch(() => {}); cli.current = null; call.current = null; ring.current = null;
      offSpk();
      audio.remove();
      setSt({ status: 'off', error: '', live: null, incoming: null });
    };
  }, [on, update]);

  /** Calls a number. Returns false when calling isn't ready (the screen falls back to the phone app). */
  const start = useCallback(async (to: string, _name = '', auto = false): Promise<boolean | null> => {
    const bad = dialProblem(to);
    if (bad) { setSt(s => ({ ...s, error: bad })); return null; }
    const c = cli.current; if (!c || call.current) return false;
    const d = to.replace(/\D/g, '').slice(-10);
    const ref = auto ? `${agent || 'a'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` : '';
    setSt(s => (s.error ? { ...s, error: '' } : s));
    try {
      // the server reads who is calling (and auto-dial's reference) from clientState, then dials from the local number
      const tc = c.newCall({ destinationNumber: `+1${d}`, callerNumber: '', audio: true, video: false, ...(micId() ? { micId: micId() } : {}),
        clientState: b64(JSON.stringify(ref ? { a: agent, r: ref, x: 1 } : { a: agent })) });
      call.current = tc; muted.current = false;
      stopRing(); ringStop.current = startRingback(); if (audioEl.current) audioEl.current.muted = true;
      ringLimit.current = setTimeout(() => { if (call.current === tc && !info.current.answered) { stopRing(); void tc.hangup().catch(() => {}); } }, ref ? AUTO_RING_LIMIT_MS : RING_LIMIT_MS);
      info.current = { answered: false, byMe: false, machine: false, ref, at: Date.now(), rang: false, mic: '' };
      setSt(s => ({ ...s, live: { phone: to, state: 'connecting', muted: false, incoming: false } }));
      return true;
    } catch (e) { setSt(s => ({ ...s, error: callErrorText(e) })); return false; }
  }, [agent]);
  const hangup = useCallback(() => {
    const c = call.current; if (!c) return;
    info.current.byMe = true;
    stopRing();
    void c.hangup().catch(() => {});
  }, []);
  const mute = useCallback(() => {
    const c = call.current; if (!c) return;
    muted.current = !muted.current;
    if (muted.current) c.muteAudio(); else c.unmuteAudio();
    setSt(s => (s.live ? { ...s, live: { ...s.live, muted: muted.current } } : s));
  }, []);
  const digits = useCallback((k: string) => { call.current?.dtmf(k); }, []);
  /** Answers the ringing call. A call already going (or still ringing out) is hung up first, like a real phone. */
  const answer = useCallback(async () => {
    const c = ring.current; if (!c) return;
    const old = call.current;
    if (old) {
      info.current.byMe = true; void old.hangup().catch(() => {});
      for (let k = 0; k < 40 && call.current === old; k++) await new Promise(r => setTimeout(r, 50));   // its end gets logged first
      if (call.current === old) { stopRing(); call.current = null; setSt(s => ({ ...s, live: null })); }
    }
    if (ring.current !== c) return;   // the caller gave up meanwhile
    ring.current = null; call.current = c; muted.current = false;
    info.current = { answered: true, byMe: false, machine: false, ref: '', at: Date.now(), rang: true, mic: '' };
    setSt(s => ({ ...s, incoming: null, live: { phone: c.options.remoteCallerNumber ?? '', state: 'open', muted: false, incoming: true } }));
    void c.answer().catch(e => setSt(s => ({ ...s, error: callErrorText(e, 'Could not answer') })));
  }, []);
  const decline = useCallback(() => { const c = ring.current; ring.current = null; if (c) declined.current.add(c.id); void c?.hangup().catch(() => {}); setSt(s => ({ ...s, incoming: null })); }, []);
  return { ...st, level, ready: st.status === 'ready', onCall: () => !!call.current, start, hangup, mute, digits, answer, decline };
}

/** The computer has no usable microphone (Telnyx 42001-42003), so no call can start: what is wrong, and how to fix it.
 *  Null for every other error. */
export function micProblem(e: unknown, mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.userAgent)): { short: string; text: string } | null {
  const code = Number(((e as { error?: { code?: number } } | null)?.error ?? e as { code?: number } | null)?.code);
  if (code === 42001) return { short: 'Your microphone is blocked',
    text: `Your microphone is blocked, so calls can't go out. Click the icon just left of the web address, set Microphone to Allow, then reload Dispatch. Still blocked? Open ${mac ? 'System Settings > Privacy & Security > Microphone and turn on your browser' : 'Windows Settings > Privacy & security > Microphone and turn on microphone access, also for desktop apps'}.` };
  if (code === 42002) return { short: 'No microphone was found', text: "No microphone found, so calls can't go out. Plug in your headset, then reload Dispatch." };
  if (code === 42003) return { short: "Your microphone couldn't start", text: "Your microphone couldn't start, so calls can't go out. Close other apps that use it (like Zoom), plug the headset in again, then reload Dispatch." };
  return null;
}

/** Plain words for a Telnyx error event ({ error, sessionId }, or a bare error). */
export function telnyxErrorText(e: unknown): string {
  const mic = micProblem(e); if (mic) return mic.text;
  const inner = (e as { error?: unknown } | null)?.error ?? e;
  const msg = String((inner as { message?: string; description?: string } | null)?.message ?? (inner as { description?: string } | null)?.description ?? (typeof inner === 'string' ? inner : '')).trim();
  if (/websocket|socket|offline|network|connection/i.test(msg) || (typeof Event !== 'undefined' && inner instanceof Event))
    return 'The internet connection dropped for a moment. Dispatch is reconnecting; if calls don\'t work in a minute, reload the page.';
  if (/token|login|auth|credential/i.test(msg)) return 'The Dispatch calling sign-in expired. Reload the page to sign in again.';
  return callErrorText(inner, msg ? `Dispatch calling had a problem: ${msg}` : 'Dispatch calling had a problem. If calls stop working, reload the page.');
}

/** Sends the raw error to the admin's status page (at most once a minute), so the real cause can be found. */
let lastReport = 0;
function reportTelnyx(e: unknown) {
  if (Date.now() - lastReport < 60_000) return;
  lastReport = Date.now();
  const inner = (e as { error?: unknown } | null)?.error ?? e;
  let raw = '';
  try { raw = inner instanceof Event ? `Event ${inner.type}` : JSON.stringify(inner, Object.getOwnPropertyNames(inner ?? {})).slice(0, 1500); } catch { raw = String(inner); }
  void (async () => {
    try {
      const { data } = await db().auth.getSession();
      await fetch('/api/status/error', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ message: `Telnyx: ${telnyxErrorText(e)}`, stack: raw, page: 'telnyx' }) });
    } catch { /* shown on screen anyway */ }
  })();
}
