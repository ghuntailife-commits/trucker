import { PRES_STAGES, type PresStage } from '../meet/present';
import { reviewFor, type Meeting } from './manager';
export type Plan = {
  id: string;
  agent: string;
  stage: PresStage;
  task: string;
  due: string;
  target: number;
  logs: number[];
  created: number;
  closed: number | null;
  version: number;
};
export const eastern = (t: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(t);
export function validDate(s: string, at: number) {
  return (
    typeof s === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s &&
    s >= eastern(at)
  );
}
export function createPlan(p: Partial<Plan>, at: number, id: string): Plan {
  if (
    !p.agent ||
    typeof p.agent !== 'string' ||
    !p.stage ||
    !PRES_STAGES.includes(p.stage) ||
    !p.due ||
    !validDate(p.due, at) ||
    !p.target ||
    !Number.isInteger(p.target) ||
    p.target < 1 ||
    p.target > 25 ||
    typeof p.task !== 'string' ||
    !p.task.trim() ||
    p.task.length > 400
  )
    throw Error('Invalid assignment');
  return {
    id,
    agent: p.agent,
    task: p.task.trim(),
    stage: p.stage,
    due: p.due,
    target: p.target,
    logs: [],
    created: at,
    closed: null,
    version: 1,
  };
}
export function changePlan(
  p: Plan,
  action: string,
  at: number,
  admin: boolean,
  actor: string,
  due?: string,
): Plan {
  if (p.closed || (!admin && actor !== p.agent)) throw Error('Unavailable');
  const q = { ...p, version: p.version + 1 };
  if (action === 'log' && actor === p.agent && p.logs.length < p.target) q.logs = [...p.logs, at];
  else if (action === 'undo' && actor === p.agent && p.logs.length) q.logs = p.logs.slice(0, -1);
  else if (admin && action === 'close') q.closed = at;
  else if (admin && action === 'move' && due && validDate(due, at)) q.due = due;
  else throw Error('Invalid action');
  return q;
}
export function progress(p: Plan, rows: Meeting[], now: number) {
  const scores = reviewFor(p.agent, rows, now - 30 * 86400000, now).meetings.flatMap((m) => {
    const s = m.tags?.stages?.find((x) => x.stage === p.stage);
    return s?.covered && Number.isInteger(s.score) && s.score > 0 && s.score <= 5
      ? [{ at: m.at, n: s.score }]
      : [];
  });
  const group = (after: boolean) => {
    const a = scores.filter((x) => x.at >= p.created === after).slice(0, 3);
    return { count: a.length, mean: a.length === 3 ? (a.reduce((n, x) => n + x.n, 0) / 3).toFixed(1) : null };
  };
  return [group(false), group(true)];
}
