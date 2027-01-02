// Server only. A single two-month Personal statement or a batch of archived
// statements is one reversible change. MTD snapshots are never policy credits.
import { z } from 'zod';
import { dayOf, daysBetween, mark, same } from './basics';
import { changesBetween, run } from './commands';
import { emptyDoc } from './doc';
import { checkReport, currentReports } from './icm';
import { mtd as snapshot, payee as id } from './icmSchemas';
import type { Store } from './service';
import { addsUp, type Line } from './shape';

const request = z.strictObject({
  action: z.literal('icmMTD'), expected: z.number().int().min(0), report: snapshot,
});
const archive = z.strictObject({
  action: z.literal('icmArchive'), expected: z.number().int().min(0), reports: z.array(snapshot).min(1).max(110),
});
type Snapshot = z.infer<typeof snapshot>;
const serial = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
const result = (status: number, state: string) => ({ status, body: { state } });

// Use the printed calendar months. A date or a dropdown alone cannot assign
// production to a particular month. Only the archive allows historical dates.
function validSnapshot(r: Snapshot, today: string) {
  const [latest, prior] = r.months;
  return r.week === r.selectedWeek && r.asOf <= today &&
    serial(latest.month) === serial(prior.month) + 1 &&
    Math.abs(serial(latest.month) - serial(r.asOf.slice(0, 7))) <= 1 &&
    r.months.every(m => m.life.gross + m.health.gross === m.total.gross &&
      m.life.net + m.health.net === m.total.net);
}

// Undo and Restore can remove a row entirely. Protect those dates even when
// the next request uses a different batch or the regular one-week sync.
function reportHistory(history: Line[]) {
  const touched = new Set<string>(), lastSeen = new Map<string, string>();
  for (const line of history) for (const c of line.changes) if (c.part === 'reports') {
    for (const value of [c.before, c.after]) {
      if (!value || typeof value !== 'object' || !('month' in value) || !('asOf' in value) ||
          typeof value.month !== 'string' || typeof value.asOf !== 'string') continue;
      const { month, asOf } = value;
      touched.add(month + '/' + asOf);
      if ((lastSeen.get(month) ?? '') < asOf) lastSeen.set(month, asOf);
    }
  }
  return { touched, lastSeen };
}

/** Called only after the existing server pilot and authenticated owner gates. */
export async function importMTD(raw: unknown, store: Pick<Store, 'load' | 'find' | 'save'> & Partial<Pick<Store, 'backup'>>, now: number, payee: string | undefined) {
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
  if (!validSnapshot(r, today) || daysBetween(r.asOf, today) > 31) return result(422, 'invalid');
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
  if (saved.revision && store.backup) {
    const prior = await store.backup();
    if (prior.revision !== expected) return result(409, 'stale');
    const { touched } = reportHistory(prior.history.filter(line => line.kind === 'icmArchive'));
    if (changes.some(c => c.part === 'reports' && touched.has(doc.reports[c.id].month + '/' + r.asOf))) return result(409, 'review');
  }
  const answer = await store.save({ op, print, expected, kind: 'icmMTD', undoes: null, doc, changes,
    says: 'Synced Personal ICM MTD for ' + latest.month + ' and ' + prior.month + ' as of ' + r.asOf });
  if (answer.state === 'saved') return result(200, 'saved');
  if (answer.state === 'repeat') return result(200, 'unchanged');
  return result(409, 'stale');
}

/** Backfill the missing dates in one reversible save. An archive is a set of
 * snapshots, never a sum, and a second pass can fill gaps in the first one. */
export async function importArchive(raw: unknown, store: Pick<Store, 'backup' | 'save'>, now: number, payee: string | undefined) {
  if (!id.safeParse(payee).success) return result(403, 'setup');
  const parsed = archive.safeParse(raw);
  if (!parsed.success) return result(422, 'invalid');
  const { reports, expected } = parsed.data;
  if (reports.some(r => r.payee !== payee || r.selectedPayee !== payee)) return result(403, 'identity');
  const today = dayOf(now, 'America/New_York');
  if (!reports.every(r => validSnapshot(r, today))) return result(422, 'invalid');
  const review = (month: string, asOf: string) => ({ status: 409, body: { state: 'review', month, asOf } });
  const byDate = new Map<string, Snapshot>();
  for (const r of reports) {
    const prior = byDate.get(r.asOf);
    if (prior && !same(prior, r)) {
      const changed = r.months.find((m, i) => !same(m, prior.months[i]));
      return review(changed?.month ?? r.months[0].month, r.asOf);
    }
    byDate.set(r.asOf, r);
  }
  const ordered = [...byDate.values()].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const saved = await store.backup();
  if (!addsUp(saved)) return result(409, 'review');

  const { touched, lastSeen } = reportHistory(saved.history);
  // The report command only consults reports. Avoid cloning all weekly
  // statements, policies and notes for every inserted date.
  let staged = { ...emptyDoc(), reports: saved.doc.reports };
  const conflictsList: { month: string; asOf: string }[] = [];
  for (const r of ordered) for (const m of r.months) {
    const { month } = m, { asOf } = r;
    const previous = currentReports(saved.doc, month);
    const day = previous.find(x => x.asOf === asOf);
    if (day && day.gross === m.total.gross && day.net === m.total.net) continue;
    // Gross and net can have different last dates. Only a later saved value
    // for BOTH makes a conflicting historical row harmless to skip.
    const covered = previous.some(x => x.asOf > asOf && x.gross != null) &&
      previous.some(x => x.asOf > asOf && x.net != null);
    if (touched.has(month + '/' + asOf) || (!covered && (lastSeen.get(month) ?? '') > asOf)) {
      if (!covered) return review(month, asOf);
      conflictsList.push({ month, asOf });
      continue;
    }
    const next = { do: 'report' as const, month, asOf, ...m.total, note: 'Dispatch Assistant · Personal MTD · Week ' + r.week };
    const checked = checkReport(staged, next, today);
    // Reversals and adjustments can lower totals or put net above gross.
    // Only the archive accepts these after both printed totals reconcile.
    if (!checked.ok || checked.warnings.some(w => !['older', 'grossDown', 'netDown', 'netOverGross'].includes(w.code))) return review(month, asOf);
    const newId = 'icm-mtd-' + asOf + '-' + r.months[0].month + '-' + month;
    if (Object.hasOwn(staged.reports, newId)) return review(month, asOf);
    const change = run(staged, next, { now, today, people: new Map(), held: new Map(), newId });
    if (!change.ok) return review(month, asOf);
    staged = change.doc;
  }
  const doc = { ...saved.doc, reports: staged.reports };
  const changes = changesBetween(saved.doc, doc);
  const success = (added: number) => ({ status: 200, body: {
    state: added ? 'saved' : 'unchanged', added, skipped: ordered.length * 2 - added,
    conflicts: conflictsList.length, conflictsList,
  } });
  if (!changes.length) return success(0);
  if (expected !== saved.revision) return result(409, 'stale');
  const print = mark(ordered.map(r => [r.asOf, r.week, r.months]));
  const answer = await store.save({
    expected, op: 'icm-archive-' + print, print, kind: 'icmArchive', undoes: null, doc, changes,
    says: 'Added ' + changes.length + ' Personal ICM MTD snapshots from the archive',
  });
  if (answer.state === 'saved') return success(changes.length);
  if (answer.state === 'repeat') return success(0);
  return result(409, 'stale');
}
