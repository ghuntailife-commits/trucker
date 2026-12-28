'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import s from './productionParts.module.css';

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
