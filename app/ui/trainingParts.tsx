'use client';
// Small pieces every Training drill shares: the score, the one thing to fix, the back bar, and a box to type in when
// there is no microphone.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PresStage } from '../../src/meet/present';
import { canSpeak, hush, speak } from './trainingVoice';
import s from './training.module.css';

export type Tool = 'call' | 'sprint' | 'run' | 'rules' | 'eapp' | 'warmup';
/** Opens a drill, already pointed at something. Coaching uses this to send a weak part straight to its practice. */
export interface Drill { tool: Tool; stage?: PresStage }

export const tone = (n: number | null) => (n == null ? '' : n >= 8 ? s.good : n >= 5 ? s.mid : s.low);
export const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;

/** Each drill opens with this: where you are, and the way back. Focus lands here, so the keyboard starts in the right place. */
export function DrillTop({ title, note, onBack, back = 'All practice', children }: { title: string; note?: string; onBack: () => void; back?: string; children?: ReactNode }) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); h.current?.scrollIntoView({ block: 'nearest' }); }, [title]);
  return <header className={s.top}>
    <button className="linkish" onClick={onBack}>← {back}</button>
    <div className={s.topRow}><h2 ref={h} tabIndex={-1}>{title}</h2>{children}</div>
    {note && <p>{note}</p>}
  </header>;
}

export function Score({ n, label }: { n: number; label?: string }) {
  return <div className={`${s.score} ${tone(n)}`}><b>{n}</b><span>out of 10{label ? `, ${label}` : ''}</span></div>;
}
export function Meter({ label, n, of = 10 }: { label: string; n: number; of?: number }) {
  return <div className={s.meter}><span>{label}</span><i aria-hidden="true"><em className={tone((n / of) * 10)} style={{ width: `${Math.max(3, (n / of) * 100)}%` }} /></i><b>{n}</b></div>;
}
/** The one thing to fix, with a line to say instead that can be heard out loud. */
export function FixCard({ worked, fix, line }: { worked?: string; fix: string; line?: string }) {
  useEffect(() => () => hush(), []);
  return <div className={s.fix}>
    {fix && <><h3>Fix this first</h3><p>{fix}</p></>}
    {line && <blockquote><span>Say</span><q>{line.replace(/^["“]|["”]$/g, '')}</q>{canSpeak() && <button className="linkish" onClick={() => void speak(line)}>Hear it</button>}</blockquote>}
    {worked && <><h3>What worked</h3><p>{worked}</p></>}
  </div>;
}

export function TypeBox({ label, button, onSend, autoFocus, disabled }: { label: string; button: string; onSend: (t: string) => void; autoFocus?: boolean; disabled?: boolean }) {
  const [t, setT] = useState('');
  return <form className={s.typebox} onSubmit={e => { e.preventDefault(); const x = t.trim(); if (!x) return; setT(''); onSend(x); }}>
    <input aria-label={label} placeholder={label} value={t} onChange={e => setT(e.target.value)} autoFocus={autoFocus} maxLength={1200} />
    <button className="btn" disabled={disabled || !t.trim()}>{button}</button>
  </form>;
}

/** What the microphone hears right now, or why it can't. */
export function Hearing({ text, on, hint }: { text: string; on: boolean; hint: string }) {
  return <p className={s.hearing} aria-live="off">{text || <span className={on ? '' : 'muted'}>{hint}</span>}</p>;
}
export function MicNote({ can, err, onRetry }: { can: boolean; err: string; onRetry?: () => void }) {
  if (err) return <p className="warnline" role="alert">{err}{can && onRetry && <> <button className="linkish" onClick={onRetry}>Turn the microphone back on</button></>}</p>;
  return can ? null : <p className={s.note}>This browser can’t listen. Use Chrome or Edge to talk out loud, or type your answers here.</p>;
}
export const Busy = ({ children }: { children: ReactNode }) => <div className={s.busy} role="status"><i aria-hidden="true" />{children}</div>;
