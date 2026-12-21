// Production months (George, 2026-12-01): a production month can start before the 1st. Sales on Nov 30, 2026 count
// for December. Add a month here when its production month doesn't start on the 1st ('YYYY-MM': 'YYYY-MM-DD').
import { parts, zoned } from './time';

export const PROD_STARTS: Record<string, string> = {
  '2026-12': '2026-11-30',
  '2027-01': '2026-12-21',   // George, 2026-12-20: January starts Dec 21, so December runs Nov 30 to Dec 20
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
  const opening = parts(start, tz);
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 15));
  return { y, m, start, next, prevStart, label, day: Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(opening.y, opening.m - 1, opening.d)) / 86_400_000) + 1 };
}

/** The months a sale can count for (George, 2026-12-03): the month it was sold in, one before and two after. Picking
 *  another month gives the moment it counts at: noon on that month's first day (later) or last day (earlier). */
export function monthChoices(soldAt: number, tz: string, starts = PROD_STARTS): { key: string; label: string; natural: boolean; prodAt?: number }[] {
  const pm = prodMonth(soldAt, tz, starts);
  return [-1, 0, 1, 2].map(k => {
    const [y, m] = norm(pm.y, pm.m + k);
    const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 15));
    if (k === 0) return { key: key(y, m), label, natural: true };
    const at = k > 0 ? prodStart(y, m, tz, starts) + 12 * 3_600_000 : prodStart(y, m + 1, tz, starts) - 12 * 3_600_000;
    return { key: key(y, m), label, natural: false, prodAt: at };
  });
}

/** Closed periods have an exclusive upper bound at the next production start.
 * Null follows the current period, including when a new month opens mid-session. */
export function productionWindow(now: number, selected: number | null, tz: string, starts = PROD_STARTS) {
  const live = prodMonth(now, tz, starts);
  const pm = selected != null && selected < live.start ? prodMonth(selected, tz, starts) : live;
  return { ...pm, current: pm.start === live.start, title: pm.label + ' ' + pm.y,
    days: Math.round((pm.next - pm.start) / 86_400_000) };
}
