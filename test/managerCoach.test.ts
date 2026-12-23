import { expect, it } from 'vitest';
import { reviewFor } from '../src/coach/manager';
import { demoPresentations } from '../src/meet/presDemo';
const now = Date.UTC(2026, 11, 23);
const rows = demoPresentations('a', now).slice(0, 3);
const review = (r = rows) => reviewFor('a', r, now - 7 * 86400000, now);
it('pairs two examples of a repeated concern with a strength', () => {
  expect(review().focus?.stage).toBe('Whole life vs term');
  expect(review().focus?.low).toHaveLength(2);
  expect(review().strong?.avg).toBeGreaterThanOrEqual(4);
  expect(review().sold).toBe(1);
});
it('does not use another agent, old or future meetings to reach three', () => {
  const m = rows[2];
  expect(
    review([...rows.slice(0, 2), { ...m, agentId: 'b' }, { ...m, at: now + 1 }, { ...m, at: 0 }]).scored,
  ).toBe(false);
});
it('ignores repeated meeting files even when event IDs differ', () => {
  expect(review(rows.map((m) => ({ ...m, doc: 'one' }))).meetings).toHaveLength(1);
});
it('skipped stages are not low scores', () => {
  expect(
    review(
      rows.map((m) => ({
        ...m,
        tags: { ...m.tags!, stages: m.tags!.stages?.map((s) => ({ ...s, covered: false })) },
      })),
    ).focus,
  ).toBeUndefined();
});
