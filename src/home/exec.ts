// Executive Home (George, 2026-12-20, "Executive + Blend"): the numbers behind the navy ALP panel and its three
// summaries. Pure and tested (test/exec.test.ts). Every period uses the reporting time zone and the production
// calendar in src/rules/prodMonth.ts. `at` on each sale is the moment it counts (pAt: a moved sale counts where moved).
import { parts, zoned, startOfDay, addDays } from '../rules/time';
import { prodMonth, prodStart } from '../rules/prodMonth';
import type { RangeSale } from './alpRange';

const DAY = 86_400_000;
export interface DayAlp { at: number; std: number; trial: number; sales: number }
export interface Sum { alp: number; std: number; trial: number; sales: number }
const sumOf = (xs: RangeSale[]): Sum => xs.reduce((a, s) => ({ alp: a.alp + s.alp, std: a.std + (s.trial ? 0 : s.alp), trial: a.trial + (s.trial ? s.alp : 0), sales: a.sales + 1 }),
  { alp: 0, std: 0, trial: 0, sales: 0 });
const within = (xs: RangeSale[], from: number, to: number) => xs.filter(s => s.at >= from && s.at < to);
/** % change, or null when there is nothing to compare against (then show the dollar difference only). */
export const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

function byDay(xs: RangeSale[], from: number, n: number, tz: string): DayAlp[] {
  const out = Array.from({ length: n }, (_, i) => ({ at: addDays(from, i, tz), std: 0, trial: 0, sales: 0 }));
  for (const s of xs) { const i = Math.round((startOfDay(s.at, tz) - from) / DAY); const d = out[i]; if (!d) continue;
    d.sales++; if (s.trial) d.trial += s.alp; else d.std += s.alp; }
  return out;
}

/** This week, Monday through today, against the same weekdays of the week before. */
export function weekCompare(sales: RangeSale[], now: number, tz: string) {
  const today = startOfDay(now, tz), n = ((parts(now, tz).wd + 6) % 7) + 1;
  const from = addDays(today, -(n - 1), tz), to = addDays(today, 1, tz);
  const pFrom = addDays(from, -7, tz), pTo = addDays(to, -7, tz);
  const cur = within(sales, from, to), prev = within(sales, pFrom, pTo);
  const c = sumOf(cur), p = sumOf(prev);
  return { from, to, prevFrom: pFrom, prevTo: pTo, days: n, partial: n < 7, cur: c, prev: p, diff: c.alp - p.alp, pct: pctChange(c.alp, p.alp),
    byDay: byDay(cur, from, n, tz), prevByDay: byDay(prev, pFrom, n, tz) };
}

/** This production month through today against last production month through the same calendar date (clamped to its
 *  last day). Both start at their production start, spillover days included; ends are midnight after the cutoff. In the
 *  spillover days before a month's own 1st (January starting Dec 21), last month is cut after the same number of days. */
export function monthCompare(sales: RangeSale[], now: number, tz: string) {
  const pm = prodMonth(now, tz), p = parts(now, tz), to = addDays(startOfDay(now, tz), 1, tz);
  const prev = prodMonth(pm.prevStart, tz);
  let cut: number;
  if (p.y === pm.y && p.m === pm.m) {
    const last = new Date(Date.UTC(prev.y, prev.m, 0)).getUTCDate();   // days in last month's calendar month
    cut = addDays(zoned(prev.y, prev.m, Math.min(p.d, last), 0, 0, tz), 1, tz);
  } else cut = addDays(pm.prevStart, pm.day, tz);
  cut = Math.max(pm.prevStart, Math.min(pm.start, cut));
  // An early production start can give Dec 31 an 11-day comparison and Jan 1 a
  // two-day comparison. Keep the completed spillover window until dates catch up.
  const first = zoned(pm.y, pm.m, 1, 0, 0, tz);
  const spill = Math.max(0, Math.round((first - pm.start) / DAY));
  const floor = Math.min(pm.start, addDays(pm.prevStart, spill, tz));
  const carry = now >= first && cut < floor;
  if (carry) cut = floor;
  const c = sumOf(within(sales, pm.start, to)), pv = sumOf(within(sales, pm.prevStart, cut));
  const known = sales.some(s => s.at < cut);   // Dispatch has some of last month: otherwise it's unknown, not $0
  return { carry, opening: now < first, day: pm.day, label: pm.label, prevLabel: prev.label, from: pm.start, through: startOfDay(now, tz), prevFrom: pm.prevStart, prevThrough: addDays(cut, -1, tz),
    cur: c, prev: pv, known, diff: c.alp - pv.alp, pct: known ? pctChange(c.alp, pv.alp) : null };
}

/** Running total per day of last production month, for the chart's compare line (day 1 = its first production day). */
export function prevMonthLine(sales: RangeSale[], now: number, tz: string): { at: number; total: number }[] {
  const pm = prodMonth(now, tz), n = Math.round((pm.start - pm.prevStart) / DAY);
  let run = 0;
  return byDay(within(sales, pm.prevStart, pm.start), pm.prevStart, n, tz).map(d => ({ at: d.at, total: (run += d.std + d.trial) }));
}

export interface YearMonth extends Sum { m: number; label: string; start: number; next: number; future: boolean; before: boolean }
/** The production year `now` is in (2027 begins Dec 21, 2026), month by month. `since` = Dispatch's first sale:
 *  months that ended before it are marked `before` (shown as "before Dispatch", never $0). */
export function yearSeries(sales: RangeSale[], now: number, tz: string, since: number | null) {
  const y = prodMonth(now, tz).y, start = prodStart(y, 1, tz), next = prodStart(y + 1, 1, tz);
  const months: YearMonth[] = Array.from({ length: 12 }, (_, i) => {
    const s = prodStart(y, i + 1, tz), e = prodStart(y, i + 2, tz);
    const label = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(Date.UTC(y, i, 15));
    return { m: i + 1, label, start: s, next: e, future: s > now, before: since == null || e <= startOfDay(since, tz), ...sumOf(within(sales, s, Math.min(e, now + 1))) };
  });
  const ytd = sumOf(within(sales, start, now + 1));
  const today = startOfDay(now, tz);
  return { y, start, next, months, ytd, totalDays: Math.round((next - start) / DAY), elapsedDays: Math.round((today - start) / DAY) + 1,
    daysLeft: Math.round((next - today) / DAY), prevYearKnown: since != null && since < prodStart(y - 1, 1, tz) };
}

/** Pace to a goal over a period: even pace by `elapsed` of `total` days (today counts). No goal = null. */
export function pace(goal: number | undefined, actual: number, elapsed: number, total: number, daysLeft: number) {
  if (!goal || goal <= 0) return null;
  const expected = (goal * Math.min(elapsed, total)) / total;
  const toGo = Math.max(0, goal - actual);
  return { goal, expected, ahead: actual - expected, toGo, surplus: Math.max(0, actual - goal), pct: Math.round((actual / goal) * 100),
    daysLeft, dailyNeed: daysLeft > 0 ? toGo / daysLeft : toGo, elapsed, total };
}
