/**
 * Cash value calculator for AIL whole life (George, 2026-12-16: "replicate the SaleBase cash value calculator").
 * Premiums come from the AIL 2025 Rate Book. Guaranteed cash values follow the standard nonforfeiture
 * (adjusted premium) method at 4.5% on the 2017 CSO ultimate tables: nonsmoker for non-tobacco, smoker for tobacco.
 * The rate book prints separate values for each (pages 4 and 38-43) and this reproduces its adult cash values to the
 * cent per $1,000. Children have one set of values: the composite table until 18, then nonsmoker. Paid-up insurance = cash value / net single premium, rounded up per $1,000 like the rate book.
 */
import { Q_KID_F, Q_KID_M, Q_NS_F, Q_NS_M, Q_SM_F, Q_SM_M, RATES } from './cvData';

export type Sex = 'M' | 'F';
export type Mode = 'mbd' | 'md' | 'q' | 'a';
export type Plan = 'WL' | 'PR' | 'EX' | 'SL';
export const PLAN_NAME: Record<Plan, string> = { WL: 'Whole Life', PR: 'Preferred Life', EX: 'Executive Life', SL: 'Select Life' };
export const MODE_NAME: Record<Mode, string> = { mbd: 'Monthly bank draft', md: 'Monthly direct', q: 'Quarterly', a: 'Annual' };
const PER_YEAR: Record<Mode, number> = { mbd: 12, md: 12, q: 4, a: 1 };
const RATE = 0.045, MAX_AGE = 121;

const nums = (s: string) => s.split(' ').map(Number);
const qTable = { M: [...nums(Q_KID_M), ...nums(Q_NS_M)], F: [...nums(Q_KID_F), ...nums(Q_NS_F)] }; // index = attained age 0..120
const qSmoker = { M: [...nums(Q_KID_M), ...nums(Q_SM_M)], F: [...nums(Q_KID_F), ...nums(Q_SM_F)] }; // used from issue age 18 only

type Rows = { jun: number[][]; adult: number[][] };
const rows: Partial<Record<Plan, Rows>> = {};
function rateRows(p: Plan): Rows {
  const r = RATES[p];
  return rows[p] ??= { jun: r.jun ? r.jun.split(' ').map(x => x.split(',').map(Number)) : [], adult: r.adult.split(' ').map(x => x.split(',').map(Number)) };
}

/** Which plan the rate book sells for this age and face amount, or why none. */
export function planFor(age: number, face: number): { plan: Plan } | { why: string } {
  if (!Number.isInteger(age) || age < 0 || age > 80) return { why: 'Issue ages run from 0 to 80.' };
  if (!(face >= 1000)) return { why: 'The smallest face amount is $1,000.' };
  if (age < 18) return { plan: face < 15100 ? 'WL' : face < 60000 ? 'PR' : 'EX' };
  if (face < 35000) return age <= 59 ? { plan: 'WL' } : { why: 'Under $35,000 the plan is Whole Life, which the rate book sells only up to age 59.' };
  return { plan: face < 60000 ? 'PR' : face < 120000 ? 'EX' : 'SL' };
}

/** Annual premium per $1,000 from the rate book. */
export function ratePer1000(plan: Plan, age: number, sex: Sex, tobacco: boolean): number | null {
  const r = rateRows(plan);
  if (age < 18) { const row = r.jun[age]; return row ? row[sex === 'M' ? 0 : 1] / 100 : null; }
  const row = r.adult[age - RATES[plan].lo];
  return row ? row[(sex === 'M' ? 0 : 2) + (tobacco ? 1 : 0)] / 100 : null;
}

const up = (x: number) => Math.ceil(x * 100 - 1e-7) / 100;
/** Premium in the chosen mode: monthly bank draft = annual / 12, monthly direct = 9% of annual, quarterly = 1/4 (rounded up to the cent). */
export function modalPremium(annual: number, mode: Mode): number {
  return mode === 'a' ? up(annual) : mode === 'q' ? up(annual / 4) : mode === 'md' ? up(annual * 0.09) : up(annual / 12);
}

export interface CvRow { year: number; age: number; paid: number; cv: number; pu: number }
export interface CvResult { plan: Plan; rate: number; annual: number; premium: number; perYear: number; rows: CvRow[] }

/** Guaranteed cash value and paid-up insurance per $1,000 at the end of each policy year. Tobacco counts from issue age 18. */
export function valuesPer1000(age: number, sex: Sex, tobacco: boolean): { cv: number[]; pu: number[] } {
  const q = (tobacco && age >= 18 ? qSmoker : qTable)[sex].slice(age, MAX_AGE); q[q.length - 1] = 1;
  const v = 1 / (1 + RATE), n = q.length, A = new Array(n + 1).fill(0), ad = new Array(n + 1).fill(0);
  for (let t = n - 1; t >= 0; t--) { A[t] = v * (q[t] + (1 - q[t]) * A[t + 1]); ad[t] = 1 + v * (1 - q[t]) * ad[t + 1]; }
  const nlp = A[0] / ad[0], padj = (A[0] + 1.25 * Math.min(nlp, 0.04) + 0.01) / ad[0];
  const cv: number[] = [], pu: number[] = [];
  for (let t = 0; t < n; t++) {
    const c = Math.max(0, A[t] - padj * ad[t]) * 1000;
    cv.push(Math.round(c * 100) / 100); pu.push(A[t] > 0 ? Math.ceil(c / A[t] - 1e-7) : 0);
  }
  return { cv, pu };
}

export function cashValues(o: { age: number; sex: Sex; tobacco: boolean; face: number; mode: Mode; premium?: number }): CvResult | { why: string } {
  const p = planFor(o.age, o.face);
  if ('why' in p) return p;
  const rate = ratePer1000(p.plan, o.age, o.sex, o.tobacco);
  if (rate == null) return { why: 'No rate in the rate book for that age.' };
  const annual = rate * o.face / 1000, premium = o.premium && o.premium > 0 ? o.premium : modalPremium(annual, o.mode), perYear = PER_YEAR[o.mode];
  const { cv, pu } = valuesPer1000(o.age, o.sex, o.tobacco), k = o.face / 1000;
  const out: CvRow[] = [];
  for (let t = 1; t < cv.length; t++) out.push({ year: t, age: o.age + t, paid: Math.round(premium * perYear * t * 100) / 100, cv: Math.round(cv[t] * k), pu: Math.round(pu[t] * k) });
  return { plan: p.plan, rate, annual, premium, perYear, rows: out };
}

