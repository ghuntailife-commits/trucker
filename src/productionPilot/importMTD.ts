// Server only. Import one complete two-month Personal statement as a single
// reversible change. An MTD value is a snapshot, never an extra policy credit.
import { z } from 'zod';
import { dayOf, daysBetween, isDay, isMonth, mark, MAX_CENTS } from './basics';
import { changesBetween, run } from './commands';
import { checkReport, currentReports } from './icm';
import type { Store } from './service';

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/);
const week = z.number().int().min(1).max(53);
const money = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const pair = z.strictObject({ gross: money, net: money });
const monthly = z.strictObject({
  month: z.string().refine(isMonth), life: pair, health: pair, total: pair,
});
const snapshot = z.strictObject({
  scope: z.literal('Personal'), payee: id, selectedPayee: id, week, selectedWeek: week,
  asOf: z.string().refine(isDay), months: z.tuple([monthly, monthly]),
});
const request = z.strictObject({
  action: z.literal('icmMTD'), expected: z.number().int().min(0), report: snapshot,
});
const serial = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
const result = (status: number, state: string) => ({ status, body: { state } });

/** Called only after the existing server pilot and authenticated owner gates. */
export async function importMTD(raw: unknown, store: Pick<Store, 'load' | 'find' | 'save'>, now: number, payee: string | undefined) {
  if (!id.safeParse(payee).success) return result(403, 'setup');
  if (z.strictObject({ action: z.literal('icmReady') }).safeParse(raw).success) return result(200, 'ready');
  const check = z.strictObject({ action: z.literal('icmIdentity'), payee: id }).safeParse(raw);
  if (check.success) return check.data.payee === payee ? result(200, 'matched') : result(403, 'identity');
  const parsed = request.safeParse(raw);
  if (!parsed.success) return result(422, 'invalid');
  const { report: r, expected } = parsed.data;
  if (r.payee !== payee || r.selectedPayee !== payee) return result(403, 'identity');
  const today = dayOf(now, 'America/New_York');
  const [latest, prior] = r.months;
  // Check the printed calendar month pair for plausibility. Never assign a
  // Dispatch production month from a date, or infer a period from a dropdown.
  if (r.week !== r.selectedWeek || r.asOf > today || daysBetween(r.asOf, today) > 31 ||
      serial(latest.month) !== serial(prior.month) + 1 ||
      Math.abs(serial(latest.month) - serial(r.asOf.slice(0, 7))) > 1 ||
      r.months.some(m => m.life.gross + m.health.gross !== m.total.gross ||
        m.life.net + m.health.net !== m.total.net)) return result(422, 'invalid');
  const saved = await store.load();
  let doc = saved.doc;
  const op = 'icm-mtd-' + r.asOf + '-' + latest.month;
  const print = mark([r.asOf, r.week, r.months]);
  const note = 'Dispatch Assistant · Personal MTD · Week ' + r.week;
  for (const m of r.months) {
    const day = currentReports(doc, m.month).find(x => x.asOf === r.asOf);
    if (day && day.gross === m.total.gross && day.net === m.total.net) continue;
    // Never override a manual edit, an explicit removal or a warning. A newer
    // report can still update both months, including the prior month's total.
    if (Object.values(doc.reports).some(x => x.month === m.month && x.asOf >= r.asOf)) return result(409, 'review');
    const next = { do: 'report' as const, month: m.month, ...m.total, asOf: r.asOf, note };
    const checked = checkReport(doc, next, today);
    if (!checked.ok || checked.warnings.length) return result(409, 'review');
    const newId = op + '-' + m.month;
    if (Object.hasOwn(doc.reports, newId)) return result(409, 'review');
    const change = run(doc, next, { now, today, people: new Map(), held: new Map(), newId });
    if (!change.ok) return result(409, 'review');
    doc = change.doc;
  }
  const changes = changesBetween(saved.doc, doc);
  if (!changes.length) return result(200, 'unchanged');
  // A previous save followed by Undo or Restore must stay undone.
  if (await store.find(op)) return result(409, 'review');
  if (expected !== saved.revision) return result(409, 'stale');
  const answer = await store.save({ op, print, expected, kind: 'icmMTD', undoes: null, doc, changes,
    says: 'Synced Personal ICM MTD for ' + latest.month + ' and ' + prior.month + ' as of ' + r.asOf });
  if (answer.state === 'saved') return result(200, 'saved');
  if (answer.state === 'repeat') return result(200, 'unchanged');
  return result(409, 'stale');
}
