// Server only. The pilot route checks the sign-in, role and active account
// before calling this function. Only the month summary can enter the store.
import { z } from 'zod';
import { dayOf, mark, same } from './basics';
import { releaseSchema } from './bridge';
import { changesBetween } from './commands';
import type { Store } from './service';

const payeeId = z.string().regex(/^\d{2,16}$/);
const request = z.strictObject({
  action: z.literal('saveRelease'),
  payee: payeeId,
  expected: z.number().int().nonnegative(),
  month: releaseSchema.refine(m => m.status === 'matched' && !!m.ledger),
});

const result = (status: number, state: string) => ({ status, body: { state } });

export async function saveRelease(raw: unknown, store: Pick<Store, 'load' | 'save'>, now: number, payee: string | undefined) {
  if (!payeeId.safeParse(payee).success) return result(403, 'setup');
  const parsed = request.safeParse(raw);
  if (!parsed.success) return result(422, 'invalid');
  const { month, expected } = parsed.data;
  if (parsed.data.payee !== payee) return result(403, 'identity');
  const key = month.month;
  if (key > dayOf(now, 'America/New_York').slice(0, 7)) return result(422, 'invalid');

  const saved = await store.load();
  const existing = saved.doc.releases?.[key];
  if (existing) return same(existing, month) ? result(200, 'unchanged') : result(409, 'review');
  if (expected !== saved.revision) return result(409, 'stale');

  // A delayed retry cannot recreate a month after Undo. A deliberate new save
  // following Undo gets a fresh revision and therefore its own operation ID.
  const doc = { ...saved.doc, releases: { ...saved.doc.releases, [key]: month } };
  const answer = await store.save({
    op: 'backend-' + key + '-' + expected, expected, print: mark(month),
    doc, kind: 'saveRelease', undoes: null, changes: changesBetween(saved.doc, doc),
    says: 'Saved Backend and cash release summary for ' + key,
  });
  if (answer.state === 'saved') return result(200, 'saved');
  if (answer.state === 'repeat') return result(200, 'unchanged');
  return result(409, 'stale');
}
