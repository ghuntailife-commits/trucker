// Server only. The private route authenticates the owner before calling this.
// Store personal report evidence separately from credits, totals and policy links.
import { z } from 'zod';
import { dayOf, mark, same } from './basics';
import { changesBetween } from './commands';
import { archiveLabel, archiveTooLarge, type ArchivedWeek } from './doc';
import { payee as payeeId, weeklyReports, type WeeklyPreview } from './icmSchemas';
import type { Store } from './service';

const request = z.strictObject({
  action: z.literal('icmArchiveWeekly'), expected: z.number().int().min(0),
  payee: payeeId, reports: z.array(weeklyReports).min(1).max(110),
});
const fail = (status: number, state: 'identity' | 'setup' | 'invalid' | 'review' | 'stale') => ({ status, body: { state } });
const done = (added: number, total: number) => ({
  status: 200, body: { state: added ? 'saved' : 'unchanged', added, skipped: total - added },
});
// Policy order may differ between the live and archived screens. The order
// of events within each policy is evidence and is deliberately left intact.
function normalized(r: WeeklyPreview, period: string): ArchivedWeek {
  const { payee: _payee, ...week } = r;
  week.period = period;
  week.rows.sort((a, b) => a.policy < b.policy ? -1 : a.policy > b.policy ? 1 : 0);
  return week;
}
export async function importArchiveWeekly(raw: unknown, store: Pick<Store, 'load' | 'save' | 'backup'>, now: number, payee: string | undefined) {
  if (!payeeId.safeParse(payee).success) return fail(403, 'setup');
  if (archiveTooLarge(raw)) return fail(413, 'invalid');
  const parsed = request.safeParse(raw);
  if (!parsed.success) return fail(422, 'invalid');
  const { expected, reports } = parsed.data;
  if (parsed.data.payee !== payee || reports.some(r => r.payee !== payee)) return fail(403, 'identity');

  const source = reports[0].source, batch = new Map<string, ArchivedWeek>(), today = dayOf(now, 'America/New_York');
  for (const r of reports) {
    const label = archiveLabel(r);
    if (r.source !== source || !label || label.day > today || batch.has(label.key) ||
        r.rows.some(row => row.events.some(e => e.run > today || ('submitted' in e && e.submitted > today)))) return fail(422, 'invalid');
    batch.set(label.key, normalized(r, label.period));
  }
  const saved = await store.load();
  const weekly = { ...saved.doc.weekly }, added = new Set<string>();
  for (const [key, week] of batch) {
    if (Object.hasOwn(weekly, key)) {
      if (!same(weekly[key], week)) return fail(409, 'review');
    } else {
      weekly[key] = week;
      added.add(key);
    }
  }
  if (!added.size) return done(0, reports.length);
  if (expected !== saved.revision) return fail(409, 'stale');
  if (archiveTooLarge(weekly)) return fail(413, 'invalid');
  // Undo and restore can remove just part of an earlier batch. Protect each
  // such week even when the retry is bundled with a different set of reports.
  if (saved.revision) {
    const prior = await store.backup();
    if (prior.revision !== expected) return fail(409, 'stale');
    if (prior.history.some(h => h.changes.some(c => c.part === 'weekly' && added.has(c.id)))) return fail(409, 'review');
  }
  const doc = { ...saved.doc, weekly }, changes = changesBetween(saved.doc, doc);
  const print = mark(changes), op = 'icm-weekly-' + source + '-' + print;
  const label = source === 'advance' ? 'Advance' : 'Submit';
  const answer = await store.save({ expected, op, print, doc, changes, undoes: null, kind: 'icmArchiveWeekly',
    says: 'Saved ' + added.size + ' Personal Weekly ' + label + (added.size === 1 ? ' statement' : ' statements') });
  if (answer.state === 'saved') return done(added.size, reports.length);
  if (answer.state === 'repeat') return done(0, reports.length);
  return fail(409, answer.state === 'reused' ? 'review' : 'stale');
}
