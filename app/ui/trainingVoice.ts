'use client';
// Training's ears and voice, both free and built into the browser (Chrome, Edge and Safari). Nothing is recorded: the
// browser turns speech into words, and only the words are used. Without a microphone everything can be typed instead.
import { useCallback, useEffect, useRef, useState } from 'react';

interface Rec { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
type Win = { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
const recClass = () => (typeof window === 'undefined' ? null : (window as unknown as Win).SpeechRecognition ?? (window as unknown as Win).webkitSpeechRecognition ?? null);

const WHY: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it beside the web address, or type instead.',
  'service-not-allowed': 'This browser won’t turn speech into words. Use Chrome or Edge, or type instead.',
  'audio-capture': 'No microphone was found. Plug one in, or type instead.',
  network: 'Speech to words needs the internet, and it dropped. Type instead, or try again.',
};

export interface Ear { /** this browser can listen */ can: boolean; on: boolean; text: string; err: string; start(): void; stop(): void; /** hands over what was heard and starts clean */ take(): string }
/** Listens until told to stop. onPause runs when the person has said something and then gone quiet for pauseMs. */
export function useEar(onPause?: (text: string) => void, pauseMs = 1700): Ear {
  const [can, setCan] = useState(false), [on, setOn] = useState(false), [text, setText] = useState(''), [err, setErr] = useState('');
  const me = useRef({ rec: null as Rec | null, want: false, kept: '', live: '', quiet: 0 as unknown as ReturnType<typeof setTimeout>, began: 0, quick: 0, gone: false });
  const pause = useRef(onPause); pause.current = onPause;
  useEffect(() => { setCan(!!recClass()); }, []);
  const all = () => `${me.current.kept} ${me.current.live}`.replace(/\s+/g, ' ').trim();

  const open = useCallback(() => {
    const m = me.current, R = recClass(); if (!R || m.rec) return;
    const r = new R(); m.rec = r; m.began = Date.now();
    r.lang = 'en-US'; r.interimResults = true;
    r.continuous = !/Android/i.test(navigator.userAgent);   // Android repeats itself in continuous mode; short listens in a row don't
    r.onresult = e => {
      if (m.rec !== r) return;
      m.live = Array.from(e.results).map(x => x[0].transcript).join(' '); const t = all(); setText(t);
      clearTimeout(m.quiet);
      if (pause.current && t) m.quiet = setTimeout(() => { if (m.want) pause.current?.(all()); }, pauseMs);
    };
    r.onerror = e => { if (m.rec !== r || e.error === 'no-speech' || e.error === 'aborted') return; m.want = false; setErr(WHY[e.error] ?? 'The microphone stopped. Try again, or type instead.'); };
    // the browser stops listening by itself after a silence: keep the words, and listen again if we still want to
    r.onend = () => {
      if (m.rec !== r) return;
      m.rec = null; m.kept = all(); m.live = '';
      m.quick = Date.now() - m.began < 400 ? m.quick + 1 : 0;
      if (m.want && m.quick < 6) setTimeout(() => { if (m.want) open(); }, 120);
      else { if (m.want) setErr('The microphone keeps stopping. Close other apps that use it, or type instead.'); m.want = false; setOn(false); }
    };
    try { r.start(); } catch { m.rec = null; m.want = false; setOn(false); setErr('The microphone did not start. Try again, or type instead.'); }
  }, [pauseMs]);
  const drop = useCallback(() => { const m = me.current, r = m.rec; clearTimeout(m.quiet); m.rec = null; try { r?.abort(); } catch { /* already stopped */ } }, []);
  const start = useCallback(() => { const m = me.current; if (m.want || m.gone || !recClass()) return; m.want = true; m.quick = 0; setErr(''); setOn(true); open(); }, [open]);
  const stop = useCallback(() => { const m = me.current; m.want = false; m.kept = all(); m.live = ''; drop(); setOn(false); }, [drop]);
  const take = useCallback(() => {
    const m = me.current, t = all(); m.kept = ''; m.live = ''; setText('');
    if (m.rec) { drop(); if (m.want) setTimeout(() => { if (m.want) open(); }, 60); }
    return t;
  }, [drop, open]);
  // once its screen is gone it never opens the microphone again, whatever was still on its way
  useEffect(() => { const m = me.current; m.gone = false; return () => { m.gone = true; m.want = false; drop(); }; }, [drop]);
  return { can, on, text, err, start, stop, take };
}

// ---------- the client's voice ----------
const MAN = /\b(guy|davis|tony|jason|andrew|brian|christopher|eric|roger|steffan|david|mark|aaron|fred|alex|tom|google uk english male)\b/i;
const WOMAN = /\b(jenny|aria|michelle|ava|emma|nancy|sara|zira|samantha|victoria|allison|susan|google us english)\b/i;
function pickVoice(who: 'm' | 'f'): SpeechSynthesisVoice | null {
  const us = speechSynthesis.getVoices().filter(v => /^en[-_]US/i.test(v.lang)), any = us.length ? us : speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  const fit = any.filter(v => (who === 'm' ? MAN : WOMAN).test(v.name)), from = fit.length ? fit : any;
  return from.find(v => /natural|online|premium|enhanced/i.test(v.name)) ?? from[0] ?? null;
}
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
export const hush = () => { if (canSpeak()) speechSynthesis.cancel(); };
/** Says it out loud and resolves when finished, or stopped. Never leaves the caller waiting if the browser goes silent. */
export function speak(text: string, who: 'm' | 'f' = 'm'): Promise<void> {
  if (!canSpeak() || !text) return Promise.resolve();
  return new Promise(done => {
    hush();
    const u = new SpeechSynthesisUtterance(text), v = pickVoice(who);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = 1.04; u.pitch = who === 'm' ? 0.92 : 1.04;
    const t = setTimeout(() => done(), 2500 + text.length * 95);
    u.onend = u.onerror = () => { clearTimeout(t); done(); };
    speechSynthesis.speak(u);
  });
}

/** Seconds since start while on. Stops counting when off, and picks up where it left off. */
export function useClock(on: boolean): { secs: number; reset(): void } {
  const [secs, setSecs] = useState(0), kept = useRef(0), from = useRef(0);   // kept = time banked before the last start or reset
  useEffect(() => {
    if (!on) return;
    from.current = Date.now();
    const now = () => kept.current + (Date.now() - from.current) / 1000, t = setInterval(() => setSecs(now()), 200);
    return () => { clearInterval(t); kept.current = now(); setSecs(kept.current); };
  }, [on]);
  return { secs, reset: useCallback(() => { kept.current = 0; from.current = Date.now(); setSecs(0); }, []) };
}
