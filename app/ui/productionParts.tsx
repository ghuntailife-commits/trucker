'use client';
// Small pieces shared by the Production page, the MOD view, Today's notice and the Home summary (T-030, private preview).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ACTION_LABEL, daysApart, SOURCE_LABEL, type ActionItem, type SourceId, type Urgency } from '../../src/production/deals';
import type { SourceHealth } from '../../src/production/desk';
import type { Hold } from '../../src/production/modWorkflow';
import { startOfDay } from '../../src/rules/time';
import { TZ } from './shared';
import s from './productionDesk.module.css';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const mdF = fmt({ month: 'short', day: 'numeric' }), wdF = fmt({ weekday: 'short' }), tF = fmt({ hour: 'numeric', minute: '2-digit' });
export const shortDay = (t: number | null) => (t == null ? 'Unknown' : mdF.format(t));
export const money = (v: number) => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const cents = (v: number | null) => (v == null ? '' : '$' + (v / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }));

export function when(t: number | null, today: number) {
  if (!t) return 'never';
  const n = daysApart(startOfDay(t, TZ), today, TZ);
  return n === 0 ? `today ${tF.format(t)}` : n === 1 ? `yesterday ${tF.format(t)}` : n > 1 && n < 6 ? `${wdF.format(t)} ${tF.format(t)}` : mdF.format(t);
}
export function dueText(t: number | null, today: number) {
  if (t == null) return 'No due date';
  const n = daysApart(today, t, TZ);
  return n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} overdue` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : n < 7 ? `Due ${wdF.format(t)}` : `Due ${mdF.format(t)}`;
}
export const URGENCY: Record<Urgency, string> = { overdue: 'Overdue', today: 'Today', soon: 'Next 2 days', later: 'Later', none: 'No date' };

/** "AWS checked today 8:12 AM", or what is wrong with it. */
export function sourceText(x: SourceHealth, today: number) {
  return x.health === 'login' ? `Sign-in needed \u00b7 last read ${when(x.checkedAt, today)}` : x.health === 'never' ? 'Not checked yet' : x.health === 'stale' ? `Not checked since ${when(x.checkedAt, today)}` : `Checked ${when(x.checkedAt, today)}`;
}

export function Status({ text }: { text: string }) {
  const tone = /reversed|reduced|below zero/.test(text) ? s.red : /MOD open|Conservation open|Conservation and|and MOD/.test(text) ? s.amber : /note open/.test(text) ? s.blue : /^Posted$/.test(text) ? s.green : /unverified|unknown|not read/.test(text) ? s.grey : s.violet;
  return <span className={`${s.status} ${tone}`}>{text}</span>;
}
export const Kind = ({ a }: { a: Pick<ActionItem, 'kind' | 'id'> }) => <span className={`${s.kind} ${s['k_' + a.kind] ?? ''}`}>{ACTION_LABEL[a.kind]}{a.kind === 'mod' && ` ${a.id}`}</span>;
export const Src = ({ id }: { id: SourceId }) => <em className={s.src}>{SOURCE_LABEL[id]}</em>;

export function Holds({ holds }: { holds: Hold[] }) {
  return holds.length ? <div className={s.reqhold} role="alert"><b>Can&rsquo;t go on yet</b><ul className={s.holds}>{holds.map(h => <li key={h.code}>{h.detail}</li>)}</ul></div> : null;
}

// ---------- Panels on top of each other ----------

const layers: object[] = [];
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/** Can Tab land here? Anything inside a folded "details" can't be reached, except the line that unfolds it. */
const reachable = (x: HTMLElement) => {
  for (let d = x.closest<HTMLElement>('details:not([open])'); d; d = d.parentElement?.closest<HTMLElement>('details:not([open])') ?? null)
    if (d.querySelector(':scope > summary') !== x) return false;
  return x.getClientRects().length > 0;
};

/** Escape closes only the top panel, Tab stays inside it, and focus goes back to whatever opened it. */
function useLayer(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = {}, opener = document.activeElement as HTMLElement | null, el = box.current!;
    layers.push(me);
    (el.querySelector<HTMLElement>('[data-first]') ?? el).focus();
    const key = (e: KeyboardEvent) => {
      if (layers.at(-1) !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(reachable), at = document.activeElement;
      if (!all.length) return;
      const edge = e.shiftKey ? all[0] : all.at(-1)!;
      if (!el.contains(at) || at === edge || at === el) { e.preventDefault(); (e.shiftKey ? all.at(-1)! : all[0]).focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); layers.splice(layers.indexOf(me), 1); if (opener?.isConnected) opener.focus(); };
  }, []);
  return box;
}

export function Drawer({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useLayer(onClose);
  return <><div className={s.scrim} onClick={onClose} /><div ref={box} tabIndex={-1} className={`${s.drawer} ${wide ? s.wide : ''}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div></>;
}
export function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useLayer(onClose), id = useId();
  return <div className={s.popbg} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} tabIndex={-1} className={s.pop} role="dialog" aria-modal="true" aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2><button className="iconbtn" aria-label="Close" onClick={onClose}>{'\u2715'}</button></header>
      {children}
    </div></div>;
}

/** One line saying what was done. Always needed before something counts as the agent's part being finished. */
export function ProofLine({ label, ask, button, onSave, disabled }: { label: string; ask: string; button: string; onSave: (note: string) => void; disabled?: boolean }) {
  const [t, setT] = useState('');
  return <form className={s.proof} onSubmit={e => { e.preventDefault(); if (t.trim()) onSave(t.trim()); }}>
    <label><span>{label}</span><input value={t} onChange={e => setT(e.target.value)} placeholder={ask} maxLength={160} disabled={disabled} /></label>
    <button className="btn" disabled={!t.trim() || disabled}>{button}</button></form>;
}
