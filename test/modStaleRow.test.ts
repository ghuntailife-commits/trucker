// T-030: a stale row must not bring a cleared MOD back (Codex's replay check, PRODUCTION_DELIVERY.md, 2026-12-24).
// The `it.fails` block reproduces the defect in src/production/deals.ts queue() at #75 head 1814277. It passes only while
// the defect exists. Integration step for #75: settle each deal in ownDeals() and queue(), then change `it.fails` to `it`.
import { describe, expect, it } from 'vitest';
import { clearAction, counts, creditTotal, nextAction, queue, statusLine, type ActionItem, type Deal, type SourceCheck } from '../src/production/deals';
import { settleDeal, settleRows } from '../src/production/modWorkflow';

const DAY = 86_400_000;
const today = Date.UTC(2027, 0, 10, 5);
const at = (n: number) => today + n * DAY + 10 * 3_600_000;
const ok: SourceCheck[] = (['dispatch', 'aws', 'icm', 'mods'] as const).map(source => ({ source, checkedAt: today, state: 'ok' }));

/** Same values as acceptance() in test/productionDeals.test.ts, which #75 owns and does not export. */
function acceptance(): Deal {
  return {
    id: 'a', agentId: 'me', insured: 'Test Person', contactId: 'c', appNumber: 'APP-1', plan: 'WL', alp: 1200, alpType: 'Standard',
    evidence: [
      { stage: 'written', at: at(-40), seenAt: at(-40), source: 'dispatch' },
      { stage: 'submitted', at: at(-39), seenAt: at(-39), source: 'aws' },
      { stage: 'awsCleared', at: at(-38), seenAt: at(-38), source: 'aws' },
      { stage: 'sgaApproved', at: at(-37), seenAt: at(-37), source: 'aws' },
      { stage: 'icmUploaded', at: at(-37), seenAt: at(-36), source: 'icm' },
      { stage: 'posted', at: at(-35), seenAt: at(-35), source: 'icm' },
    ],
    actions: [{ id: 'mod', kind: 'mod', source: 'mods', openedAt: at(-4), dueAt: at(2), seenAt: at(-1), summary: 'Underwriting MOD', next: 'Answer it' }],
    requests: [], credits: [{ period: 'Jan', gross: 1200, net: 1200, seenAt: at(-35) }],
  };
}
const stale = acceptance().actions[0];
const cleared = clearAction(acceptance(), 'mod', at(0)).actions[0];
const mod2: ActionItem = { ...stale, id: 'mod2', dueAt: at(4), summary: 'Second MOD' };
const withRows = (actions: ActionItem[]): Deal => ({ ...acceptance(), actions });
const ORDERS: [string, ActionItem[]][] = [
  ['cleared, stale, mod2', [cleared, stale, mod2]], ['stale, cleared, mod2', [stale, cleared, mod2]],
  ['cleared, mod2, stale', [cleared, mod2, stale]], ['stale, mod2, cleared', [stale, mod2, cleared]],
  ['mod2, cleared, stale', [mod2, cleared, stale]], ['mod2, stale, cleared', [mod2, stale, cleared]],
];
const ids = (d: Deal) => queue([d], ok, today).map(i => i.action.id);
const credit = { gross: 1200, net: 1200 };

describe('#75 queue() on its own', () => {
  // Observed at 1814277: all six return ['mod', 'mod2'], with the cleared MOD first.
  it.fails.each(ORDERS)('leaves only mod2 open: %s', (_name, rows) => {
    expect(ids(withRows(rows))).toEqual(['mod2']);
  });
  it('control: without the stale row only mod2 is open', () => {
    expect(ids(withRows([cleared, mod2]))).toEqual(['mod2']);
  });
});

describe('#75 queue() with settled rows', () => {
  it.each(ORDERS)('leaves only mod2 open and credit unchanged: %s', (_name, rows) => {
    const d = settleDeal(withRows(rows));
    const q = queue([d], ok, today);
    expect(q.map(i => i.action.id)).toEqual(['mod2']);
    expect(counts(q)).toEqual({ actions: 1, policies: 1 });
    expect(nextAction(d, ok, today)!.action.id).toBe('mod2');
    expect(creditTotal(d)).toEqual(credit);
    expect(d.credits).toEqual(acceptance().credits);
    expect(statusLine(d, ok)).toBe('Netted \u00b7 MOD open');
  });
  it('gives the same rows in every order', () => {
    const results = ORDERS.map(([, rows]) => JSON.stringify([...settleRows(rows).rows].sort((a, b) => a.id.localeCompare(b.id))));
    expect(new Set(results).size).toBe(1);
  });
  it('control: clearing a MOD on one policy leaves the same MOD id on another policy open', () => {
    const other = { ...withRows([stale]), id: 'b', appNumber: 'APP-2' };
    const q = queue([withRows([cleared, stale]), other].map(d => settleDeal(d)), ok, today);
    expect(q.map(i => [i.deal.id, i.action.id])).toEqual([['b', 'mod']]);
  });
  it('a cleared MOD seen again later stays closed', () => {
    expect(ids(settleDeal(withRows([{ ...stale, seenAt: at(9) }, cleared])))).toEqual([]);
  });
  it('dropping off the list does not close it, and re-reading does not add a second action', () => {
    const rows = [{ ...stale, seenAt: at(1), missingSince: at(1) }, stale, { ...stale, seenAt: at(0) }];
    expect(ids(settleDeal(withRows(rows)))).toEqual(['mod']);
  });
  it('keeps the earliest deadline and flags copies that disagree', () => {
    for (const rows of [[stale, { ...stale, dueAt: at(1), seenAt: at(-2) }], [{ ...stale, dueAt: at(1), seenAt: at(-2) }, stale]]) {
      const r = settleRows(rows);
      expect(r.rows.map(x => x.dueAt)).toEqual([at(1)]);
      expect(r.review).toEqual([{ id: 'mod', reason: 'conflictingRows' }]);
    }
  });
  it('a higher revision after clearance stays closed and is flagged for a person', () => {
    const r = settleRows([{ ...stale, revision: 2 }, { ...cleared, revision: 1 }]);
    expect(r.rows.map(x => !!x.clearedAt)).toEqual([true]);
    expect(r.review).toEqual([{ id: 'mod', reason: 'newerAfterClearance' }]);
  });
});
