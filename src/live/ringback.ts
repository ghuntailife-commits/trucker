// Dispatch's own ring while a Telnyx call rings (George, 2026-11-30): the phone company's ring sometimes goes quiet while
// the call is still ringing, so agents hung up early. US ringback: 440 Hz + 480 Hz, 2 seconds on, 4 seconds off.

let ctx: AudioContext | null = null;

/** The ring pattern: is the tone on at this many seconds into the ring? Pure, tested in test/ringback.test.ts. */
export const ringOn = (sec: number) => sec >= 0 && sec % 6 < 2;

/** Twilio calls (George, 2026-12-18: "I often don't hear the ringback tone"): the phone company's ring doesn't always
 *  come through, so Dispatch fills in its own ring whenever the line has been quiet for a moment while it rings.
 *  When the phone company's ring (or anything else) is heard, ours stops so the two don't mix. */
export const QUIET_LEVEL = 0.02;
export const QUIET_MS = 1500;
export const fillRing = (quietForMs: number) => quietForMs >= QUIET_MS;

/** Starts the ring and returns a function that stops it (safe to call more than once). Does nothing without Web Audio. */
import { applySpeaker } from './audioDevice';

export function startRingback(): () => void {
  try {
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return () => {};
    ctx = ctx ?? new AC();
    applySpeaker(ctx);   // the agent's headset (George, 2026-12-01)
    const c = ctx;
    void c.resume().catch(() => {});
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(c.destination);
    const oscs = [440, 480].map(f => { const o = c.createOscillator(); o.frequency.value = f; o.connect(gain); o.start(); return o; });
    // schedule two minutes of on/off (calls give up after 30 seconds anyway)
    const t0 = c.currentTime + 0.05;
    for (let k = 0; k < 20; k++) {
      gain.gain.setValueAtTime(0.08, t0 + k * 6);
      gain.gain.setValueAtTime(0, t0 + k * 6 + 2);
    }
    let done = false;
    return () => {
      if (done) return; done = true;
      try { gain.gain.cancelScheduledValues(c.currentTime); gain.gain.setValueAtTime(0, c.currentTime); oscs.forEach(o => o.stop()); gain.disconnect(); } catch { /* already stopped */ }
    };
  } catch { return () => {}; }
}

/** An incoming call's ring (George, 2026-12-19: "hard to answer the call coming in"): Telnyx calls rang with no sound
 *  at all, only the card. A phone-style double ring, 0.4 s + 0.4 s every 3 seconds, louder than the ringback.
 *  Returns a function that stops it (safe to call more than once). */
export function startIncomingRing(): () => void {
  try {
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return () => {};
    ctx = ctx ?? new AC();
    applySpeaker(ctx);
    const c = ctx;
    void c.resume().catch(() => {});
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(c.destination);
    const oscs = [880, 1100].map(f => { const o = c.createOscillator(); o.frequency.value = f; o.connect(gain); o.start(); return o; });
    const t0 = c.currentTime + 0.05;
    for (let k = 0; k < 20; k++) {
      const t = t0 + k * 3;
      gain.gain.setValueAtTime(0.14, t); gain.gain.setValueAtTime(0, t + 0.4);
      gain.gain.setValueAtTime(0.14, t + 0.6); gain.gain.setValueAtTime(0, t + 1.0);
    }
    let done = false;
    return () => {
      if (done) return; done = true;
      try { gain.gain.cancelScheduledValues(c.currentTime); gain.gain.setValueAtTime(0, c.currentTime); oscs.forEach(o => o.stop()); gain.disconnect(); } catch { /* already stopped */ }
    };
  } catch { return () => {}; }
}
