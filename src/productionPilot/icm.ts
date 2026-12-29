// ICM totals and the rows behind them (T-030). A month-to-date total replaces the one before it: 8,000 then 9,000 is
// 9,000, up 1,000. The month is the ICM report's own month and is never worked out from a sale or a date.
import { dayText, daysBetween, monthText, usd } from './basics';
import type { Credit, Doc, Report } from './doc';

export type Side = 'gross' | 'net';
export interface Figure { value: number; asOf: string; before: { value: number; asOf: string } | null; change: number | null }
export interface MonthView { month: string; gross: Figure | null; net: Figure | null; asOf: string | null; reports: (Report & { grossChange: number | null; netChange: number | null })[]; old: Report[] }

const live = (d: Doc) => Object.values(d.reports).filter(r => !r.voided);
/** One report per month and report date. The one entered last wins, and the earlier ones stay in the history. */
export function currentReports(d: Doc, month: string): Report[] {
  const by = new Map<string, Report>();
  for (const r of live(d).filter(x => x.month === month)) { const had = by.get(r.asOf); if (!had || r.seq > had.seq) by.set(r.asOf, r); }
  return [...by.values()].sort((a, b) => a.asOf.localeCompare(b.asOf));
}
export const icmMonths = (d: Doc) => [...new Set([...live(d).map(r => r.month), ...Object.values(d.credits).filter(c => !c.voided).map(c => c.month)])].sort().reverse();

function figure(rs: Report[], side: Side): Figure | null {
  const has = rs.filter(r => r[side] != null), last = has.at(-1), prev = has.at(-2);
  return last ? { value: last[side]!, asOf: last.asOf, before: prev ? { value: prev[side]!, asOf: prev.asOf } : null, change: prev ? last[side]! - prev[side]! : null } : null;
}
export function monthView(d: Doc, month: string): MonthView {
  const rs = currentReports(d, month), ids = new Set(rs.map(r => r.id));
  const change = (n: number, side: Side) => { const f = figure(rs.slice(0, n + 1), side); return rs[n][side] == null ? null : f?.change ?? null; };
  return { month, gross: figure(rs, 'gross'), net: figure(rs, 'net'), asOf: rs.at(-1)?.asOf ?? null,
    reports: rs.map((r, n) => ({ ...r, grossChange: change(n, 'gross'), netChange: change(n, 'net') })).reverse(),
    old: Object.values(d.reports).filter(r => r.month === month && !ids.has(r.id)).sort((a, b) => b.seq - a.seq) };
}

export interface Warning { code: string; text: string }
export interface ReportInput { month: string; asOf: string; gross: number | null; net: number | null; note: string }
export type ReportCheck = { ok: false; error: string } | { ok: true; row: Pick<ReportInput, 'gross' | 'net'>; replaces: Report | null; older: boolean; warnings: Warning[] };

/** Check a typed report before it is saved. A blank box is never read as zero and never wipes a number already entered. */
export function checkReport(d: Doc, x: ReportInput, today: string): ReportCheck {
  if (x.gross == null && x.net == null) return { ok: false, error: 'Type the gross or the net from the report.' };
  if (x.asOf > today) return { ok: false, error: 'That report date is in the future.' };
  const rs = currentReports(d, x.month), had = rs.find(r => r.asOf === x.asOf) ?? null, last = rs.at(-1) ?? null, warnings: Warning[] = [];
  const row = { gross: x.gross ?? had?.gross ?? null, net: x.net ?? had?.net ?? null };
  if (had && had.gross === row.gross && had.net === row.net) return { ok: false, error: `The ${dayText(x.asOf)} report is already saved with these totals. Nothing to change.` };
  const older = !!last && x.asOf < last.asOf;
  if (had) warnings.push({ code: 'correction', text: `You already saved a ${dayText(x.asOf)} report. This replaces its totals. The old ones stay in the history.` });
  if (older) {   // gross and net each follow their own newest report, so an older report can still set one of them
    const after = [...rs.filter(r => r !== had), { ...(had ?? last!), ...row, asOf: x.asOf }].sort((a, b) => a.asOf.localeCompare(b.asOf));
    const say = (['gross', 'net'] as const).map(side => { const a = figure(rs, side), b = figure(after, side), name = side === 'gross' ? 'Gross' : 'Net'; return a?.value === b?.value && a?.asOf === b?.asOf ? `${name} will not change.` : `${name} will change to ${usd(b!.value)}, because no later report has it.`; });
    warnings.push({ code: 'older', text: `This report is older than the ${dayText(last!.asOf)} one. ${say.join(' ')}` });
  }
  const rest = rs.filter(r => r.asOf < x.asOf);
  for (const side of ['gross', 'net'] as const) {
    const prev = rest.filter(r => r[side] != null).at(-1), v = row[side], stays = figure(rs, side);   // a blank keeps the newest saved figure, which can be in a later report
    if (prev && v != null && v < prev[side]!) warnings.push({ code: `${side}Down`, text: `${side === 'gross' ? 'Gross' : 'Net'} is ${usd(prev[side]! - v)} lower than on ${dayText(prev.asOf)}. That is right only if the report shows a loss or reversal.` });
    if (v == null) warnings.push({ code: `${side}Blank`, text: `${side === 'gross' ? 'Gross' : 'Net'} is blank, so it stays ${stays ? `at the ${dayText(stays.asOf)} figure` : 'not entered'}. Blank is not zero.` });
  }
  if (row.gross != null && row.net != null && row.net > row.gross) warnings.push({ code: 'netOverGross', text: 'Net is higher than gross. Check that they are not swapped.' });
  if (daysBetween(x.asOf, `${x.month}-01`) > 15) warnings.push({ code: 'early', text: `${dayText(x.asOf)} is early for ${monthText(x.month)}. Use the month printed on the report.` });
  return { ok: true, row, replaces: had, older, warnings };
}

// ---------- Rows that explain the total ----------

export const liveCredits = (d: Doc) => Object.values(d.credits).filter(c => !c.voided).sort((a, b) => a.run.localeCompare(b.run) || a.seq - b.seq);
const ref = (s: string) => s.trim().toLowerCase();
/** Rows that could be the same ICM row: the same row number, or the same day and amounts when a number is missing. */
export function lookalikes(d: Doc, x: Pick<Credit, 'month' | 'run' | 'ref' | 'gross' | 'net'>, skip?: string) {
  const all = liveCredits(d).filter(c => c.id !== skip);
  return { sameRef: x.ref.trim() ? all.find(c => c.month === x.month && ref(c.ref) === ref(x.ref)) ?? null : null,
    alike: all.filter(c => c.run === x.run && c.gross === x.gross && c.net === x.net && !(x.ref.trim() && c.ref.trim())) };
}

export interface Explained { matched: number; held: number; rest: number; later: number; rows: number }
/** How much of the newest report the rows explain. Rows dated after the report wait for the next one. Nothing here changes the total. */
export function explained(d: Doc, month: string, side: Side): Explained | null {
  const f = monthView(d, month)[side];
  if (!f) return null;
  const rows = liveCredits(d).filter(c => c.month === month), inside = rows.filter(c => c.run <= f.asOf);
  const sum = (xs: Credit[]) => xs.reduce((t, c) => t + c[side], 0), matched = sum(inside.filter(c => c.policyId)), held = sum(inside.filter(c => !c.policyId));
  return { matched, held, rest: f.value - matched - held, later: rows.length - inside.length, rows: inside.length };
}
/** ICM rows matched to one person, one line per ICM month. Different months are never added together. */
export function personCredit(d: Doc, insuredId: string) {
  const mine = new Set(Object.values(d.policies).filter(p => p.insuredId === insuredId).map(p => p.id)), by = new Map<string, { month: string; gross: number; net: number; rows: Credit[] }>();
  for (const c of liveCredits(d)) if (c.policyId && mine.has(c.policyId)) {
    const m = by.get(c.month) ?? { month: c.month, gross: 0, net: 0, rows: [] };
    m.gross += c.gross; m.net += c.net; m.rows.push(c); by.set(c.month, m);
  }
  return [...by.values()].sort((a, b) => b.month.localeCompare(a.month));
}
