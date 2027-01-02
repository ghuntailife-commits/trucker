// Training (George, 2027-01-01): practice, kept apart from Coaching, which reads real calls and presentations.
// This file is what gets remembered about practice, and everything worked out from it: averages, who is improving, the
// daily streak, and the new agent path. Pure, tested in test/training.test.ts. Every score is out of 10, like Coaching's.

export const KINDS = ['call', 'sprint', 'run', 'rules', 'eapp', 'warmup'] as const;
export type Kind = typeof KINDS[number];
export const KIND_LABEL: Record<Kind, string> = {
  call: 'Phone roleplay', sprint: 'Objection sprint', run: 'Presentation run-through', rules: 'Say this, not that', eapp: 'Live eApp', warmup: 'Warm-up',
};

/** One finished practice. score null = practiced, not graded. part = only a piece of it (one part of the presentation,
 *  an eApp that was planned but not written), so it never counts toward the new agent path. */
export interface Log { at: number; kind: Kind; label: string; score: number | null; fix: string; secs: number; part?: true; /** made once per practice, so saving it twice keeps one */ id?: string }
export interface Tick { at: number; by: string }
export interface PathState { startedAt: number; by: string; done: Record<string, Tick>; signoff: (Tick & { note: string }) | null }
export interface TrainRecord { v: 1; logs: Log[]; path: PathState | null }

export const MAX_LOGS = 400;
export const emptyRecord = (): TrainRecord => ({ v: 1, logs: [], path: null });

const txt = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const clampScore = (x: unknown): number | null => {
  const n = typeof x === 'number' ? x : NaN;
  return Number.isFinite(n) ? Math.round(Math.min(10, Math.max(0, n)) * 10) / 10 : null;
};
export function cleanLog(x: unknown, now: number): Log | null {
  const o = (x ?? {}) as Record<string, unknown>;
  if (!(KINDS as readonly string[]).includes(String(o.kind))) return null;
  const secs = Number(o.secs);
  return { at: now, kind: o.kind as Kind, label: txt(o.label, 80), score: clampScore(o.score), fix: txt(o.fix, 300), secs: Number.isFinite(secs) ? Math.round(Math.min(7200, Math.max(0, secs))) : 0, ...(o.part ? { part: true as const } : {}), ...(/^[\w-]{8,40}$/.test(String(o.id ?? '')) ? { id: String(o.id) } : {}) };
}
/** Adds it once: a double click, or a second try after the internet dropped, never counts twice. */
export const addLog = (r: TrainRecord, l: Log): TrainRecord => (l.id && r.logs.some(x => x.id === l.id) ? r : { ...r, logs: [...r.logs, l].slice(-MAX_LOGS) });
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// ---------- progress ----------
export interface KindSum { kind: Kind; n: number; avg: number | null; /** last 5 scores against the 5 before them */ trend: number | null; last: number | null }
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function sumKind(logs: Log[], kind: Kind): KindSum {
  const l = logs.filter(x => x.kind === kind);
  const s = l.map(x => x.score).filter((x): x is number => x != null);
  const now = mean(s.slice(-5)), before = s.length >= 6 ? mean(s.slice(-10, -5)) : null;
  return { kind, n: l.length, avg: now, trend: now != null && before != null ? Math.round((now - before) * 10) / 10 : null, last: l.length ? l[l.length - 1].at : null };
}

const DAY = 86_400_000;
export const etDate = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const isWeekend = (ymd: string) => [0, 6].includes(new Date(`${ymd}T12:00:00Z`).getUTCDay());
const prevDay = (ymd: string) => new Date(Date.parse(`${ymd}T12:00:00Z`) - DAY).toISOString().slice(0, 10);

/** Warm-ups in a row, counting working days. A weekend off never breaks it, and today only counts once it is done. */
export function warmupStreak(logs: Log[], now: number): number {
  const days = new Set(logs.filter(l => l.kind === 'warmup').map(l => etDate(l.at)));
  let d = etDate(now), n = 0;
  if (!days.has(d)) d = prevDay(d);
  for (let i = 0; i < 400; i++, d = prevDay(d)) {
    if (days.has(d)) n++;
    else if (!isWeekend(d)) break;
  }
  return n;
}
export const warmedUpToday = (logs: Log[], now: number) => logs.some(l => l.kind === 'warmup' && etDate(l.at) === etDate(now));

// ---------- the new agent path ----------
export type Phase = 'Day one' | 'First week' | 'Live';
export const PHASES: Phase[] = ['Day one', 'First week', 'Live'];
/** need: Dispatch checks it off from practice. Without one, George ticks it himself. 'Live' steps come after the sign-off. */
export interface PathStep { id: string; phase: Phase; title: string; detail: string; need?: { kind: Kind; count: number; score: number } }
export interface TrainSettings { steps: PathStep[]; openers: string[]; /** AI turns one agent may use a day */ agentDaily: number; /** AI dollars a day for the whole team's practice */ teamUsd: number }

/** A starting point, not George's own list: every step can be changed on Training > Team. */
export const SAMPLE_STEPS: PathStep[] = [
  { id: 'licensed', phase: 'Day one', title: 'Licensed and set up', detail: 'State life license active, appointed, and signed in to Dispatch.' },
  { id: 'rules', phase: 'Day one', title: 'Say this, not that', detail: 'Score 9 or better twice. These are the lines that keep you out of trouble.', need: { kind: 'rules', count: 2, score: 9 } },
  { id: 'warm', phase: 'Day one', title: 'Three warm-ups', detail: 'One opener, one objection, one short call. About ten minutes each.', need: { kind: 'warmup', count: 3, score: 0 } },
  { id: 'calls', phase: 'First week', title: 'Five good practice calls', detail: 'Score 7 or better on five phone roleplays.', need: { kind: 'call', count: 5, score: 7 } },
  { id: 'sprint', phase: 'First week', title: 'Three good objection sprints', detail: 'Score 7 or better three times.', need: { kind: 'sprint', count: 3, score: 7 } },
  { id: 'run', phase: 'First week', title: 'Two presentation run-throughs', detail: 'Opening to DocuSign, scoring 7 or better both times.', need: { kind: 'run', count: 2, score: 7 } },
  { id: 'eapp', phase: 'First week', title: 'Three live eApps', detail: 'Size up the family, build the plan and write it. Score 8 or better on three.', need: { kind: 'eapp', count: 3, score: 8 } },
  { id: 'shadow', phase: 'First week', title: 'Sit in on two live presentations', detail: 'Watch someone do it for real, then talk it over.' },
  { id: 'george', phase: 'First week', title: 'Roleplay with your manager', detail: 'One booking call and one full presentation, live.' },
  { id: 'firstday', phase: 'Live', title: 'First day of live calls', detail: 'Go over the first five calls together.' },
  { id: 'firstsale', phase: 'Live', title: 'First sale', detail: 'Written, signed and submitted.' },
];
export const defaultSettings = (): TrainSettings => ({ steps: SAMPLE_STEPS, openers: [], agentDaily: 150, teamUsd: 10 });

export function cleanSettings(x: unknown): TrainSettings {
  const o = (x ?? {}) as Partial<TrainSettings>, d = defaultSettings(), seen = new Set<string>();
  const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
  const steps = (Array.isArray(o.steps) ? o.steps : d.steps).slice(0, 40).flatMap((s): PathStep[] => {
    const id = txt(s?.id, 40), title = txt(s?.title, 90);
    if (!id || !title || seen.has(id) || !PHASES.includes(s.phase)) return [];
    seen.add(id);
    const n = s.need, need = n && (KINDS as readonly string[]).includes(n.kind) ? { kind: n.kind, count: Math.round(num(n.count, 1, 50, 1)), score: num(n.score, 0, 10, 0) } : undefined;
    return [{ id, phase: s.phase, title, detail: txt(s.detail, 240), ...(need ? { need } : {}) }];
  });
  return { steps, openers: (Array.isArray(o.openers) ? o.openers : []).map(l => txt(l, 400)).filter(Boolean).slice(0, 12),
    agentDaily: Math.round(num(o.agentDaily, 0, 1000, d.agentDaily)), teamUsd: num(o.teamUsd, 0, 200, d.teamUsd) };
}

export interface StepView { step: PathStep; done: boolean; have: number; want: number; at: number | null; by: string }
/** Where someone is on the path. Practice counts from the day they started it. */
export function pathView(r: TrainRecord, steps: PathStep[]): { steps: StepView[]; before: { done: number; of: number }; ready: boolean; signed: boolean; finished: boolean } {
  const p = r.path;
  const view = steps.map((step): StepView => {
    const n = step.need;
    if (!n) { const t = p?.done[step.id]; return { step, done: !!t, have: t ? 1 : 0, want: 1, at: t?.at ?? null, by: t?.by ?? '' }; }
    const was = p?.done[step.id];
    if (was) return { step, done: true, have: n.count, want: n.count, at: was.at, by: '' };
    const ok = r.logs.filter(l => l.kind === n.kind && !l.part && l.at >= (p?.startedAt ?? 0) && (n.score <= 0 || (l.score ?? -1) >= n.score));
    return { step, done: ok.length >= n.count, have: Math.min(ok.length, n.count), want: n.count, at: ok[n.count - 1]?.at ?? null, by: '' };
  });
  const before = view.filter(s => s.step.phase !== 'Live');
  const done = before.filter(s => s.done).length;
  const signed = !!p?.signoff;
  return { steps: view, before: { done, of: before.length }, ready: !!p && done === before.length && !signed, signed, finished: signed && view.every(s => s.done) };
}
/** Writes down the practice steps that are done, so they stay done when old practices drop off the end of the list. */
export function latch(r: TrainRecord, steps: PathStep[]): TrainRecord {
  if (!r.path) return r;
  const done = { ...r.path.done };
  for (const v of pathView(r, steps).steps) if (v.step.need && v.done && !done[v.step.id]) done[v.step.id] = { at: v.at ?? Date.now(), by: 'practice' };
  return { ...r, path: { ...r.path, done } };
}
export type PathStatus = 'none' | 'learning' | 'ready' | 'signed';
export const pathStatus = (r: TrainRecord, steps: PathStep[]): PathStatus => {
  if (!r.path) return 'none';
  const v = pathView(r, steps); return v.signed ? 'signed' : v.ready ? 'ready' : 'learning';
};
export const startPath = (r: TrainRecord, by: string, now: number): TrainRecord => (r.path ? r : { ...r, path: { startedAt: now, by, done: {}, signoff: null } });
export function tickStep(r: TrainRecord, steps: PathStep[], id: string, on: boolean, by: string, now: number): TrainRecord | null {
  const s = steps.find(x => x.id === id);
  if (!r.path || !s || s.need) return null;
  const done = { ...r.path.done };
  if (on) done[id] = { at: now, by }; else delete done[id];
  return { ...r, path: { ...r.path, done } };
}
export const signOff = (r: TrainRecord, on: boolean, by: string, note: string, now: number): TrainRecord | null =>
  (r.path ? { ...r, path: { ...r.path, signoff: on ? { at: now, by, note: txt(note, 400) } : null } } : null);

// ---------- the manager's view ----------
/** What a manager gets for one person: the row, where they are on the path, and their latest practices. */
export interface TeamEntry { row: TeamRow; steps: StepView[]; startedAt: number | null; signoff: PathState['signoff']; recent: Log[] }
export function teamEntry(agent: string, r: TrainRecord, steps: PathStep[], now: number): TeamEntry {
  return { row: teamRow(agent, r, steps, now), steps: pathView(r, steps).steps, startedAt: r.path?.startedAt ?? null, signoff: r.path?.signoff ?? null, recent: r.logs.slice(-12).reverse() };
}
export interface TeamRow { agent: string; last: number | null; week: number; prevWeek: number; sums: Record<Kind, KindSum>; streak: number; status: PathStatus; before: { done: number; of: number }; /** the score moving most over the last 5 */ moving: { kind: Kind; by: number } | null; weakest: Kind | null }
export function teamRow(agent: string, r: TrainRecord, steps: PathStep[], now: number): TeamRow {
  const sums = Object.fromEntries(KINDS.map(k => [k, sumKind(r.logs, k)])) as Record<Kind, KindSum>;
  const graded = KINDS.filter(k => k !== 'warmup').map(k => sums[k]);
  const moves = graded.filter(s => s.trend != null && Math.abs(s.trend) >= 0.5).sort((a, b) => Math.abs(b.trend!) - Math.abs(a.trend!));
  const low = graded.filter(s => s.avg != null).sort((a, b) => a.avg! - b.avg!)[0];
  return { agent, last: r.logs.length ? r.logs[r.logs.length - 1].at : null, week: r.logs.filter(l => l.at > now - 7 * DAY).length,
    prevWeek: r.logs.filter(l => l.at <= now - 7 * DAY && l.at > now - 14 * DAY).length, sums, streak: warmupStreak(r.logs, now),
    status: pathStatus(r, steps), before: pathView(r, steps).before, moving: moves[0] ? { kind: moves[0].kind, by: moves[0].trend! } : null, weakest: low && low.avg! < 8 ? low.kind : null };
}
