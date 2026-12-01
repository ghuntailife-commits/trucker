// Production months (George, 2026-12-01): a production month can start before the 1st. Sales on Nov 30, 2026 count
// for December. Add a month here when its production month doesn't start on the 1st ('YYYY-MM': 'YYYY-MM-DD').
import { parts, zoned } from './time';

export const PROD_STARTS: Record<string, string> = {
  '2026-12': '2026-11-30',
};

const key = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
const norm = (y: number, m: number): [number, number] => (m < 1 ? [y - 1, m + 12] : m > 12 ? [y + 1, m - 12] : [y, m]);

/** When production month y-m starts (midnight in tz). */
export function prodStart(y: number, m: number, tz: string, starts = PROD_STARTS): number {
  [y, m] = norm(y, m);
  const o = starts[key(y, m)];
  if (o) { const [a, b, c] = o.split('-').map(Number); return zoned(a, b, c, 0, 0, tz); }
  return zoned(y, m, 1, 0, 0, tz);
}

/** The production month `now` falls in: its start, the next one's start, and its name ("December"). */
export function prodMonth(now: number, tz: string, starts = PROD_STARTS): { y: number; m: number; start: number; next: number; prevStart: number; label: string; day: number } {
  const p = parts(now, tz);
  let [y, m] = [p.y, p.m];
  if (now >= prodStart(y, m + 1, tz, starts)) [y, m] = norm(y, m + 1);
  else if (now < prodStart(y, m, tz, starts)) [y, m] = norm(y, m - 1);
  const start = prodStart(y, m, tz, starts), next = prodStart(y, m + 1, tz, starts), prevStart = prodStart(y, m - 1, tz, starts);
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 15));
  return { y, m, start, next, prevStart, label, day: Math.floor((now - start) / 86_400_000) + 1 };
}
