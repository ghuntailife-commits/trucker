// What Dispatch costs to run (George, 2026-12-08: "keep track of whats costing money so I can project how much each
// month is going to cost"). Pure helpers for the Costs view on Team (admin only); tested in test/costs.test.ts.
// Sources: Twilio Usage Records, Telnyx Usage Reports, Dispatch's own Claude tally (src/ai/spend.ts) and the
// monthly bills George types in (kv dispatch-costs/fixed).

export interface Bill { name: string; usd: number }
export interface Line { key: 'twilio' | 'telnyx' | 'claude'; label: string; today: number | null; month: number | null; lastMonth: number | null;
  parts?: { name: string; usd: number }[]; note?: string }

/** Wall-clock parts of a time in a zone. */
function parts(t: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(t).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}
/** The UTC time of a wall-clock moment in a zone. */
export function zoned(y: number, m: number, d: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d);
  const p = parts(guess, tz);
  const off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess;
  const t = guess - off;
  const p2 = parts(t, tz);   // across a clock change the offset moves; one more pass settles it
  const off2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second) - t;
  return guess - off2;
}

/** Midnight today, the start of this month, next month and last month, in the zone. */
export function periods(now: number, tz = 'America/New_York') {
  const p = parts(now, tz);
  const ny = p.month === 12 ? p.year + 1 : p.year, nm = p.month === 12 ? 1 : p.month + 1;
  const ly = p.month === 1 ? p.year - 1 : p.year, lm = p.month === 1 ? 12 : p.month - 1;
  const ymd = (y: number, m: number, d = 1) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return {
    today: zoned(p.year, p.month, p.day, tz), month: zoned(p.year, p.month, 1, tz), next: zoned(ny, nm, 1, tz), last: zoned(ly, lm, 1, tz),
    todayKey: ymd(p.year, p.month, p.day), monthKey: ymd(p.year, p.month).slice(0, 7), lastKey: ymd(ly, lm).slice(0, 7),
    daysInMonth: new Date(Date.UTC(ny, nm - 1, 1) - 86_400_000).getUTCDate(), day: p.day,
  };
}

/** The month at today's pace: spent so far divided by how much of the month has gone by. */
export function project(month: number | null, now: number, tz = 'America/New_York'): number | null {
  if (month == null) return null;
  const p = periods(now, tz);
  const gone = (now - p.month) / (p.next - p.month);
  return gone <= 0 ? month : Math.round((month / Math.max(gone, 1 / 48)) * 100) / 100;
}

/** Which Telnyx usage metrics are money: the charge itself and carrier fees (text fees). */
export function moneyMetrics(metrics: string[]): string[] {
  return metrics.filter(m => m === 'cost' || m === 'customer_carrier_fee');
}
/** Adds up the money fields of a Telnyx usage report. */
export function sumReport(rows: Record<string, unknown>[], metrics: string[]): number {
  let t = 0;
  for (const r of rows) for (const m of metrics) { const v = Number(r[m]); if (Number.isFinite(v)) t += v; }
  return Math.round(t * 10000) / 10000;
}

/** Claude spend from the daily tallies (kv dispatch-ai-spend/<YYYY-MM-DD>). */
export function sumAi(days: { day: string; by: Record<string, { usd?: number }> }[], test: (day: string) => boolean): number {
  let t = 0;
  for (const d of days) if (test(d.day)) for (const f of Object.values(d.by ?? {})) t += f?.usd ?? 0;
  return Math.round(t * 100) / 100;
}

/** Cleans the bills George types in. */
export function cleanBills(x: unknown): Bill[] {
  if (!Array.isArray(x)) return [];
  return x.slice(0, 30).map(b => ({ name: String((b as Bill)?.name ?? '').trim().slice(0, 60), usd: Math.round(Number((b as Bill)?.usd) * 100) / 100 }))
    .filter(b => b.name && Number.isFinite(b.usd) && b.usd >= 0);
}

/** The month all together: usage so far, usage at today's pace, and the fixed bills on top. */
export function totals(lines: Line[], bills: Bill[], now: number, tz = 'America/New_York') {
  const add = (f: (l: Line) => number | null) => Math.round(lines.reduce((s, l) => s + (f(l) ?? 0), 0) * 100) / 100;
  const fixed = Math.round(bills.reduce((s, b) => s + b.usd, 0) * 100) / 100;
  const usage = add(l => l.month), pace = add(l => project(l.month, now, tz));
  return { today: add(l => l.today), usage, pace, fixed, projected: Math.round((pace + fixed) * 100) / 100, lastMonth: add(l => l.lastMonth) };
}
