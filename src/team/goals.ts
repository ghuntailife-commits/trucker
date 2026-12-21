// Goals each agent sets for themselves (George, 2026-12-20: "allow users to edit their own yearly and monthly goals").
// Kept in kv dispatch-goals-<agent> (the agent's own row), laid over the admin's team settings when the team loads.
import type { AgentSetting } from './agents';

export const GOAL_FIELDS = ['goal', 'yearGoal', 'dialGoal', 'bookGoal', 'presGoal'] as const;
export type Goals = Partial<Pick<AgentSetting, typeof GOAL_FIELDS[number]>>;

const MAX: Record<typeof GOAL_FIELDS[number], number> = { goal: 1_000_000, yearGoal: 10_000_000, dialGoal: 2000, bookGoal: 100, presGoal: 100 };

/** Only whole, positive, sane numbers; anything else is left out (so a bad row never wipes a goal). yearGoal 0 = cleared. */
export function cleanGoals(v: unknown): Goals {
  const out: Goals = {};
  if (!v || typeof v !== 'object') return out;
  for (const f of GOAL_FIELDS) {
    const n = Number((v as Record<string, unknown>)[f]);
    if (!Number.isFinite(n) || n < 0 || n > MAX[f]) continue;
    if (n === 0 && f !== 'yearGoal') continue;
    out[f] = Math.round(n);
  }
  return out;
}

export const pickGoals = (a: AgentSetting): Goals => cleanGoals(Object.fromEntries(GOAL_FIELDS.map(f => [f, a[f] ?? (f === 'yearGoal' ? 0 : undefined)])));
