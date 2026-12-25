'use client';
// The one in-memory Production state (T-030, private preview). It lives above the pages, so Production, Today and Home read
// the same queue and nothing resets when the agent moves between them. A reload starts the made-up data over.
// Nothing here reads a real source, stores, sends or submits.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearAction, type Deal, type ItemRef, type QuestionnaireTicket } from '../../src/production/deals';
import { buildDesk, productionSummary, type Desk, type ProductionFilter, type ProductionSummary, type ProductionTarget } from '../../src/production/desk';
import { emptyBoard, receive, recordMissing, standing, type CarrierOutcome, type Hold, type ModBoard, type Result, type StatusEvidence } from '../../src/production/modWorkflow';
import { attachSampleLetters, sampleBoard, sampleDeals, sampleSources, sampleStatus } from '../../src/production/sample';
import { startOfDay } from '../../src/rules/time';
import { TZ } from './shared';

export type From = 'today' | 'home';
export interface View { filter: ProductionFilter; dealId: string | null; modId: string | null; month: string | null }
export type Pretend = 'cleared' | 'denied' | 'correction' | 'oldCopy' | 'missing';
export interface StepProof { at: number; note: string }
export interface Checklist { ticket: QuestionnaireTicket; steps: Partial<Record<'reviewed' | 'delivered' | 'thread', StepProof>> }

export interface Production {
  on: boolean; agent: string; now: number; today: number; desk: Desk; summary: ProductionSummary; status: StatusEvidence[];
  view: View; setView: (v: Partial<View>) => void;
  /** Which page a Today or Home link came from, so "back" goes there. */
  from: From | null; open: (t: ProductionTarget, from: From) => void; back: () => void; leave: () => void;
  changeDeal: (id: string, f: (d: Deal, at: number) => Deal) => void;
  /** Run one MOD step. Returns the reasons when it is refused. */
  mod: (f: (b: ModBoard, at: number) => Result | Promise<Result>) => Promise<Hold[]>;
  pretend: (caseId: string, what: Pretend) => Promise<void>; pretendCleared: (dealId: string, item: ItemRef) => void;
  /** Text still being typed, kept while moving around. */
  work: Record<string, unknown>; put: (key: string, value: unknown) => void;
  checklists: Record<string, Checklist>; setChecklist: (key: string, c: Checklist | null) => void;
}

const START: View = { filter: 'action', dealId: null, modId: null, month: null };

export function useProduction(agent: string, clock: number, on: boolean, goTo: (p: 'production' | From) => void): Production {
  const [born] = useState(() => Date.now());
  const [deals, setDeals] = useState<Deal[]>(() => (on ? sampleDeals(born, agent, TZ) : []));
  const [board, setBoard] = useState<ModBoard>(() => (on ? sampleBoard(born, agent, deals, TZ) : emptyBoard(agent, [])));
  const [stamp, setStamp] = useState(born);
  const now = Math.max(clock, stamp), today = startOfDay(now, TZ);

  // One step at a time, each on the newest board, so two quick taps can't both use one approval.
  const live = useRef(board), line = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback(<X,>(job: (at: number) => Promise<X>): Promise<X> => { const p = line.current.then(() => job(Date.now())); line.current = p.catch(() => {}); return p; }, []);
  const save = useCallback((b: ModBoard, at: number) => { live.current = b; setBoard(b); setStamp(at); }, []);
  const mod = useCallback<Production['mod']>(f => run(async at => { const r = await f(live.current, at); if (!r.ok) return r.holds; save(r.board, at); return []; }), [run, save]);
  useEffect(() => { if (on) void run(async at => save(await attachSampleLetters(live.current, at), at)); }, [on, run, save]);

  const pretend = useCallback<Production['pretend']>((caseId, what) => run(async at => {
    let b = live.current;
    const c = b.cases.find(x => x.id === caseId);
    if (!c) return;
    const s = standing(c), r = s.row, rev = s.revision ?? 1;
    const outcome = (kind: CarrierOutcome['kind'], revision: number): CarrierOutcome => ({ fictional: true, type: 'outcome', kind, accountId: r.accountId, writerId: r.writerId, policyNumber: r.policyNumber,
      insured: r.insured, modId: r.modId, revision, effectiveAt: at, evidenceRef: 'made-up carrier decision', seenAt: at });
    if (what === 'cleared' || what === 'denied') b = receive(b, outcome(what, rev));
    if (what === 'correction') b = [outcome('correction', rev + 1), { ...r, revision: rev + 1, issuedAt: at, seenAt: at, summary: `${r.summary} (changed)`, amountDueCents: r.amountDueCents == null ? null : r.amountDueCents + 2_000 }].reduce(receive, b);
    if (what === 'oldCopy') b = receive(b, { ...c.rows[0], seenAt: at });
    if (what === 'missing') b = recordMissing(b, caseId, at);
    save(await attachSampleLetters(b, at), at);
  }), [run, save]);

  const changeDeal = useCallback<Production['changeDeal']>((id, f) => { const at = Date.now(); setDeals(xs => xs.map(x => (x.id === id ? f(x, at) : x))); setStamp(at); }, []);
  const [view, setView0] = useState<View>(START);
  const setView = useCallback((v: Partial<View>) => setView0(x => ({ ...x, ...v })), []);
  const [work, setWork] = useState<Record<string, unknown>>({});
  const [checklists, setLists] = useState<Record<string, Checklist>>({});

  // A link from Today or Home adds one browser step, so the browser's or phone's Back returns to that page too.
  const [from, setFrom0] = useState<From | null>(null);
  const trip = useRef<{ from: From; pushed: boolean } | null>(null), nav = useRef(goTo);
  nav.current = goTo;
  const setFrom = useCallback((t: typeof trip.current) => { trip.current = t; setFrom0(t?.from ?? null); }, []);
  const leave = useCallback(() => setFrom(null), [setFrom]);
  const open = useCallback<Production['open']>((t, f) => {
    let pushed = false;
    try { window.history.pushState({ production: true }, ''); pushed = true; } catch { /* a locked-down frame: the on-screen Back still works */ }
    setView0(v => ({ ...v, filter: t.filter, dealId: t.dealId ?? null, modId: t.modId ?? null }));
    setFrom({ from: f, pushed });
    nav.current('production');
  }, [setFrom]);
  const home = useCallback(() => { const t = trip.current; if (!t) return; setFrom(null); setView0(v => ({ ...v, dealId: null, modId: null })); nav.current(t.from); }, [setFrom]);
  const back = useCallback(() => { if (trip.current?.pushed) window.history.back(); else home(); }, [home]);
  useEffect(() => { if (!on) return; window.addEventListener('popstate', home); return () => window.removeEventListener('popstate', home); }, [on, home]);

  const desk = useMemo(() => buildDesk({ deals, board, sources: on ? sampleSources(Math.max(born, today), TZ) : [], agentId: agent, now, startOfToday: today, tz: TZ }), [deals, board, on, born, agent, now, today]);
  const summary = useMemo(() => productionSummary(desk), [desk]);
  const status = useMemo(() => (on ? sampleStatus(born, TZ) : []), [on, born]);
  return {
    on, agent, now, today, desk, summary, status, view, setView, from, open, back, leave, changeDeal, mod, pretend, work, checklists,
    pretendCleared: (dealId, item) => changeDeal(dealId, (d, at) => clearAction(d, item, at)),
    put: (key, value) => setWork(w => ({ ...w, [key]: value })),
    setChecklist: (key, c) => setLists(x => { const { [key]: _old, ...rest } = x; return c ? { ...rest, [key]: c } : rest; }),
  };
}
