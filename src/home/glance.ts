// Home "at a glance" (George, 2026-12-20: ideas 1, 4 and 6): the dial streak and the week ahead.
import { addDays, dayKey, parts } from '../rules/time';

/** Workdays in a row with at least one dial. Sundays never break it; today only counts once it has a dial. */
export function dialStreak(dialAts: number[], now: number, tz: string): { days: number; today: boolean } {
  const days = new Set(dialAts.map(a => dayKey(a, tz)));
  const today = days.has(dayKey(now, tz));
  let n = 0;
  let at = today ? now : addDays(now, -1, tz);
  for (let i = 0; i < 400; i++) {
    if (parts(at, tz).wd === 0) { if (days.has(dayKey(at, tz))) n++; at = addDays(at, -1, tz); continue; }
    if (!days.has(dayKey(at, tz))) break;
    n++; at = addDays(at, -1, tz);
  }
  return { days: n, today };
}

export interface WeekDay { key: number; at: number; label: string; date: string; count: number; today: boolean }
/** Booked appointments for today and the next working days (Sundays skipped), `n` days in all. */
export function weekAhead(times: number[], now: number, tz: string, n = 5): WeekDay[] {
  const per = new Map<number, number>();
  for (const t of times) { const k = dayKey(t, tz); per.set(k, (per.get(k) ?? 0) + 1); }
  const out: WeekDay[] = [];
  for (let i = 0, at = now; out.length < n && i < 14; i++, at = addDays(now, i, tz)) {
    if (parts(at, tz).wd === 0) continue;
    const k = dayKey(at, tz);
    out.push({ key: k, at, today: i === 0, count: per.get(k) ?? 0,
      label: i === 0 ? 'Today' : new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(at),
      date: new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).format(at) });
  }
  return out;
}
