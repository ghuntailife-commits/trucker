// Custom ALP range on Home (George, 2026-12-20: "make it so that there can be a custom range for now").
// Pure: turns sales into running standard/trial totals per day between two dates, plus the same-length period before.
import { parts, zoned, startOfDay } from '../rules/time';

export interface RangeSale { at: number; alp: number; trial: boolean }
export interface RangeDay { std: number; trial: number; daySales: number; dayAlp: number }
export interface AlpRange { start: number; days: number; shown: RangeDay[]; std: number; trial: number; sales: number; prev: number; prevStart: number }

const DAY = 86_400_000;
/** 'YYYY-MM-DD' for a moment, in tz (what a date input holds). */
export const isoDay = (ms: number, tz: string) => { const p = parts(ms, tz); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
/** Midnight in tz of a 'YYYY-MM-DD' date, or null when it isn't one. */
export function dayStart(iso: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (!m) return null;
  return zoned(+m[1], +m[2], +m[3], 0, 0, tz);
}

/** From and to are inclusive dates. Days after `now` are part of the range (chart width) but not drawn. */
export function alpRange(sales: RangeSale[], from: string, to: string, now: number, tz: string): AlpRange | null {
  let a = dayStart(from, tz), b = dayStart(to, tz);
  if (a == null || b == null) return null;
  if (b < a) [a, b] = [b, a];
  const end = startOfDay(b + DAY * 1.5, tz);          // midnight after the last day (DST-safe)
  const days = Math.max(1, Math.round((end - a) / DAY));
  const idx = (t: number) => Math.round((startOfDay(t, tz) - a!) / DAY);
  const drawn = now < a ? 0 : Math.min(days, idx(now) + 1);
  const by = Array.from({ length: drawn }, () => ({ std: 0, trial: 0, n: 0 }));
  let std = 0, trial = 0, n = 0, prev = 0;
  const pa = a - (end - a);
  for (const s of sales) {
    if (s.at >= pa && s.at < a) { prev += s.alp; continue; }
    if (s.at < a || s.at >= end) continue;
    n++; if (s.trial) trial += s.alp; else std += s.alp;
    const d = by[idx(s.at)]; if (!d) continue;
    d.n++; if (s.trial) d.trial += s.alp; else d.std += s.alp;
  }
  let rs = 0, rt = 0;
  const shown = by.map(d => ({ std: (rs += d.std), trial: (rt += d.trial), daySales: d.n, dayAlp: d.std + d.trial }));
  return { start: a, days, shown, std, trial, sales: n, prev, prevStart: pa };
}
