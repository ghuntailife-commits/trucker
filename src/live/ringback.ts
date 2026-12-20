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

/** Incoming call rings (George, 2026-12-19: "something a little more happy", then "give me options"). Each agent picks
 *  one in the profile menu (localStorage dispatch-ring-tone); DEFAULT_RING is what everyone starts with. */
export interface RingTone { name: string; wave: OscillatorType; harm: [number, number][]; decay: number; period: number; glide?: number; notes: [number, number][] }
const NT = { C5: 523.25, E5: 659.25, G5: 783.99, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.5, G6: 1567.98 };
export const RINGTONES: Record<string, RingTone> = {
  marimba: { name: 'Marimba rise', wave: 'sine', harm: [[1, 1], [2, 0.25]], decay: 0.45, period: 2.5,
    notes: [[NT.C5, 0], [NT.E5, 0.13], [NT.G5, 0.26], [NT.C6, 0.39], [NT.G5, 0.62], [NT.C6, 0.75]] },
  bells: { name: 'Sunny bells', wave: 'sine', harm: [[1, 1], [2.76, 0.3], [5.4, 0.12]], decay: 1.1, period: 3,
    notes: [[NT.G5, 0], [NT.B5, 0.18], [NT.D6, 0.36], [NT.G6, 0.54]] },
  doorbell: { name: 'Happy doorbell', wave: 'triangle', harm: [[1, 1], [2, 0.15]], decay: 0.9, period: 3,
    notes: [[NT.E6, 0], [NT.C6, 0.35], [NT.G5, 0.7], [NT.C6, 1.05]] },
  pop: { name: 'Bubbly pops', wave: 'sine', harm: [[1, 1]], decay: 0.12, period: 2, glide: 1.5,
    notes: [[NT.C5, 0], [NT.E5, 0.1], [NT.G5, 0.2], [NT.C6, 0.3], [NT.E6, 0.45], [NT.C6, 0.55]] },
  tada: { name: 'Little fanfare', wave: 'triangle', harm: [[1, 1], [2, 0.3], [3, 0.1]], decay: 0.35, period: 2.8,
    notes: [[NT.G5, 0], [NT.G5, 0.12], [NT.G5, 0.24], [NT.C6, 0.4], [NT.E6, 0.4], [NT.G6, 0.4]] },
};
export const DEFAULT_RING = 'marimba';

/** Starts the agent's incoming-call ring (rounds = how many times it repeats; 1 for a preview).
 *  Returns a function that stops it (safe to call more than once). */
export function startIncomingRing(tone = DEFAULT_RING, rounds = 16): () => void {
  try {
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return () => {};
    ctx = ctx ?? new AC();
    applySpeaker(ctx);
    const c = ctx;
    void c.resume().catch(() => {});
    const t = RINGTONES[tone] ?? RINGTONES[DEFAULT_RING];
    const gain = c.createGain();
    gain.gain.value = 0.9;
    gain.connect(c.destination);
    const oscs: OscillatorNode[] = [];
    const last = t.notes[t.notes.length - 1][1];
    const lvl = 0.16 / Math.max(1, t.notes.filter(n => n[1] === last).length * 0.6);   // a chord plays softer per note
    const note = (f: number, at: number) => {
      const env = c.createGain();
      env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(lvl, at + 0.008); env.gain.exponentialRampToValueAtTime(0.0005, at + t.decay);
      env.connect(gain);
      for (const [mul, l] of t.harm) {
        const o = c.createOscillator(); o.type = t.wave;
        o.frequency.setValueAtTime(f * mul / (t.glide ?? 1), at);
        if (t.glide) o.frequency.exponentialRampToValueAtTime(f * mul, at + 0.05);
        const g = c.createGain(); g.gain.value = l; o.connect(g); g.connect(env);
        o.start(at); o.stop(at + t.decay + 0.05); oscs.push(o);
      }
    };
    const t0 = c.currentTime + 0.05;
    for (let r = 0; r < rounds; r++) for (const [f, dt] of t.notes) note(f, t0 + r * t.period + dt);
    let done = false;
    return () => {
      if (done) return; done = true;
      try { gain.gain.cancelScheduledValues(c.currentTime); gain.gain.setValueAtTime(0, c.currentTime); oscs.forEach(o => { try { o.stop(); } catch { /* done */ } }); gain.disconnect(); } catch { /* already stopped */ }
    };
  } catch { return () => {}; }
}
