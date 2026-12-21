// The live "Top dialers today" board on Home (George, 2026-11-28). Each agent's screen posts its own numbers for
// the day; everyone reads the whole team's. Pure parts, tested in test/board.test.ts.
import { dayKey, parts } from '../rules/time';
import type { SaleRecord } from '../rules/results';
import { pAt, saleAlp } from '../rules/results';
import { prodMonth } from '../rules/prodMonth';

export interface BoardRow { agent: string; name: string; day: number; dials: number; connects: number; booked: number; at: number;
  /** Presentations today (George, 2026-12-20). Missing on rows posted before then. */
  pres?: number;
  /** This week's Standard ALP (George, 2026-12-02: "ALP weekly leaderboard, Standard submit only"): wk = the week's Monday as yyyymmdd. */
  wk?: number; std?: number; stdN?: number;
  /** This production month's Standard ALP (George, 2026-12-08: monthly leaderboard): mo = yyyymm of the production month. */
  mo?: number; mstd?: number; mstdN?: number;
  /** This production month's sales (all types), presentations, appointments booked and dials (George, 2026-12-08: other rankings). */
  msold?: number; mpres?: number; mbook?: number; mdials?: number }

/** The Monday (Eastern) that starts the week `ms` is in, as yyyymmdd. */
export function weekKey(ms: number, tz: string): number {
  const p = parts(ms, tz);
  const noon = ms + (12 - p.h) * 3_600_000 - p.mi * 60_000;   // midday, so a clock change can't move the day
  return dayKey(noon - ((p.wd + 6) % 7) * 86_400_000, tz);
}

/** This week's Standard sales: ALP and count. Trial sales don't count. */
export function weekStandard(sales: SaleRecord[], now: number, tz: string): { std: number; stdN: number } {
  const wk = weekKey(now, tz);
  const mine = sales.filter(s => s.alpType === 'Standard' && weekKey(pAt(s), tz) === wk);
  return { std: Math.round(mine.reduce((a, s) => a + (s.alp || 0), 0) * 100) / 100, stdN: mine.length };
}

/** The production month `ms` is in, as yyyymm. */
export function monthKey(ms: number, tz: string): number { const p = prodMonth(ms, tz); return p.y * 100 + p.m; }

/** This production month's ALP, Standard plus trial, the same sum as the agent's month on Home (George, 2026-12-08:
 *  "same formula that the graph on the front page shows"). mstd keeps its old name; it is the month's whole ALP. */
export function monthStandard(sales: SaleRecord[], now: number, tz: string): { mo: number; mstd: number; mstdN: number } {
  const p = prodMonth(now, tz);
  const mine = sales.filter(s => pAt(s) >= p.start && pAt(s) < p.next);
  return { mo: p.y * 100 + p.m, mstd: Math.round(mine.reduce((a, s) => a + saleAlp(s), 0) * 100) / 100, mstdN: mine.filter(s => !s.spouse).length };
}

/** What the monthly board can rank by (George, 2026-12-08: "most presentations, etc."). */
export type MonthMetric = 'alp' | 'sold' | 'pres' | 'book' | 'dials' | 'close';
export const MONTH_METRICS: { key: MonthMetric; label: string; title: string }[] = [
  { key: 'alp', label: 'ALP', title: 'ALP' }, { key: 'sold', label: 'Sales', title: 'Sales' },
  { key: 'pres', label: 'Presented', title: 'Presentations' }, { key: 'book', label: 'Booked', title: 'Appointments booked' },
  { key: 'dials', label: 'Dials', title: 'Dials' }, { key: 'close', label: 'Close %', title: 'Close rate' },
];
/** Close rate needs a few presentations to mean anything. */
export const CLOSE_MIN_PRES = 3;
export function metricValue(r: BoardRow, m: MonthMetric): number {
  if (m === 'alp') return r.mstd ?? 0;
  if (m === 'sold') return r.msold ?? 0;
  if (m === 'pres') return r.mpres ?? 0;
  if (m === 'book') return r.mbook ?? 0;
  if (m === 'dials') return r.mdials ?? 0;
  return (r.mpres ?? 0) >= CLOSE_MIN_PRES ? (r.msold ?? 0) / (r.mpres ?? 1) : 0;
}
/** This month's board by any metric, highest first; ties go to more ALP. */
export function rankMonth(rows: BoardRow[], mo: number, m: MonthMetric): BoardRow[] {
  return rows.filter(r => r && r.mo === mo && metricValue(r, m) > 0)
    .sort((a, b) => metricValue(b, m) - metricValue(a, m) || (b.mstd ?? 0) - (a.mstd ?? 0));
}

/** The board's total for the whole ranked team, not just the rows shown (consultant review 2026-12-20: Home summed only
 *  the top 10). Close rate is never summed: returns null for it. */
export function monthTotal(ranked: BoardRow[], m: MonthMetric): number | null {
  if (m === 'close') return null;
  return Math.round(ranked.reduce((a, r) => a + metricValue(r, m), 0) * 100) / 100;
}

/** This month's ALP board: Standard ALP, highest first. */
export function rankAlpMonth(rows: BoardRow[], mo: number): BoardRow[] {
  return rows.filter(r => r && r.mo === mo && (r.mstd ?? 0) > 0).sort((a, b) => (b.mstd ?? 0) - (a.mstd ?? 0) || (b.mstdN ?? 0) - (a.mstdN ?? 0));
}

/** This week's ALP board: Standard ALP, highest first. */
export function rankAlp(rows: BoardRow[], wk: number): BoardRow[] {
  return rows.filter(r => r && r.wk === wk && (r.std ?? 0) > 0).sort((a, b) => (b.std ?? 0) - (a.std ?? 0) || (b.stdN ?? 0) - (a.stdN ?? 0));
}

/** Today's rows, most dials first (then reached, then booked); yesterday's numbers drop off at midnight Eastern. */
export function rankBoard(rows: BoardRow[], day: number): BoardRow[] {
  return rows.filter(r => r && r.day === day && r.dials > 0)
    .sort((a, b) => b.dials - a.dials || b.connects - a.connects || b.booked - a.booked || a.at - b.at);
}

/** Initials for the round badge: "Gracie Lynn" -> "GL", "Anum" -> "AN". */
export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] ?? '?').slice(0, 2)).toUpperCase();
}

/** "Live" while the agent dialed in the last 15 minutes. */
export const isLive = (r: BoardRow, now: number) => now - r.at < 15 * 60_000;
