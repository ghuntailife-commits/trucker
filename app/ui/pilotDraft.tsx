'use client';
// What was typed into a pilot form, tied to the saved version the form was opened on (T-030). When that same part changes on
// another screen, the form stops and shows both before anything can be saved. Unrelated changes never get in the way.
import { useEffect, useState } from 'react';
import { mark } from '../../src/productionPilot/basics';
import type { Loaded } from '../../src/productionPilot/service';
import { baseOf, mergeFields, moved, type Base, type Result, type Slice } from '../../src/productionPilot/session';
import type { PilotDesk } from './pilotState';
import c from './pilot.module.css';

export interface Draft { base: Base; slice: Slice; /** Set while the saved version differs from the one this form was opened on. */ clash: null | { lines: string[]; gone: boolean; keep: () => void } }
interface Watch<T> { /** The saved part this form is about. */ slice: Slice; /** The same fields as saved now. Left out when the form only adds to that part. */ now?: (l: Loaded) => T; labels?: Partial<Record<keyof T, string>>; /** How a field's value reads on screen. */ show?: (k: keyof T, v: string) => string; /** What the saved part says now, for a form that only adds to it. */ about?: (l: Loaded) => string }

export function useDraft<T extends Record<string, string>>(desk: PilotDesk, x: Watch<T>, start: T): [T, (f: T) => void, Draft] {
  const l = desk.data!, [f, setF] = useState(start), [opened, setOpened] = useState(start), [base, setBase] = useState(() => baseOf(l, x.slice));
  let clash: Draft['clash'] = null;
  if (moved(l, base, x.slice)) {
    const gone = x.slice(l) == null, now = gone || !x.now ? null : x.now(l), m = now ? mergeFields(opened, now, f) : null, show = (k: keyof T, v: string) => (v ? x.show?.(k, v) ?? v : 'empty');
    const lines = m ? m.theirs.map(k => `${x.labels?.[k] ?? String(k)} is now ${show(k, now![k])}${m.both.includes(k) ? `. You typed ${show(k, f[k])}` : ''}.`) : [];
    clash = { gone, lines: lines.length ? lines : gone ? [] : [x.about?.(l) ?? 'Another part of it changed.'], keep: () => { if (m) { setF(m.fields); setOpened(now!); } setBase(baseOf(l, x.slice)); } };
  }
  return [f, setF, { base, slice: x.slice, clash }];
}

export function Clash({ d }: { d?: Draft }) {
  if (!d?.clash) return null;
  const { gone, lines, keep } = d.clash;
  return <div className={`${c.warnbox} ${c.wide}`} role="alert"><p><b>{gone ? 'This was removed on another screen.' : 'This changed on another screen while you had it open.'}</b></p>
    {gone ? <p>There is nothing left here to save to. Copy what you typed if you need it, then close this.</p> : <><ul>{lines.map(x => <li key={x}>{x}</li>)}</ul><button type="button" className="btn" onClick={keep}>Use the newest and keep my typing</button></>}</div>;
}

/** Follows a save that got no answer. When a later refresh shows it did go through, `onLanded` hears about it. */
export function useLost(desk: PilotDesk, onLanded: (says: string, sent: string) => void) {
  const [lost, setLost] = useState<{ op: string; sent: string } | null>(null), landed = lost && desk.data?.history.find(h => h.op === lost.op);
  useEffect(() => { if (lost && landed) { setLost(null); onLanded(landed.says, lost.sent); } }, [lost, landed]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (r: Result, what: unknown) => { if (!r.ok && r.op) setLost({ op: r.op, sent: mark(what) }); };
}
