import { expect, it } from 'vitest';
import { createPlan, changePlan, eastern, progress } from '../src/coach/assignments';
import { demoPresentations } from '../src/meet/presDemo';
const now = Date.UTC(2026, 11, 23, 18);
const p = createPlan(
  { agent: 'a', task: 'Practice the opening', stage: 'Opening', target: 1, due: '2026-12-23' },
  now,
  'sample',
);
it('uses Eastern dates across midnight', () => expect(eastern(Date.UTC(2026, 11, 24, 4))).toBe('2026-12-23'));
it.each([
  { target: 0 },
  { target: 26 },
  { target: 1.2 },
  { task: ' ' },
  { due: '2026-12-22' },
  { due: '2027-02-30' },
])('rejects bad inputs %o', (bad) => expect(() => createPlan({ ...p, ...bad }, now, 'x')).toThrow());
it('scopes practice to the assignee', () => {
  expect(() => changePlan(p, 'log', now, false, 'b')).toThrow();
  expect(() => changePlan(p, 'log', now, true, 'boss')).toThrow();
  const logged = changePlan(p, 'log', now, false, 'a');
  expect(logged.version).toBe(2);
  expect(() => changePlan(logged, 'log', now, false, 'a')).toThrow();
  expect(changePlan(logged, 'undo', now, false, 'a').logs).toEqual([]);
});
it('requires admin review to close and preserves practice when rescheduling', () => {
  const logged = changePlan(p, 'log', now, false, 'a');
  expect(() => changePlan(logged, 'close', now, false, 'a')).toThrow();
  expect(() => changePlan(logged, 'move', now, false, 'a', '2026-12-30')).toThrow();
  const moved = changePlan(logged, 'move', now, true, 'boss', '2026-12-30');
  expect(moved.logs).toEqual([now]);
  expect(moved.due).toBe('2026-12-30');
  const end = changePlan(moved, 'close', now, true, 'boss');
  expect(() => changePlan(end, 'undo', now, false, 'a')).toThrow();
});
it('requires three distinct stage scores on each side', () => {
  const rows = demoPresentations('a', now).slice(0, 3);
  const after = rows.map((m, i) => ({ ...m, id: m.id + 'x', at: now + i }));
  expect(progress(p, [...rows, ...after, after[0]], now + 2).map((x) => x.mean)).toEqual(['4.0', '4.0']);
  expect(progress(p, [...rows, after[0], after[0]], now + 2)[1]).toEqual({ mean: null, count: 1 });
});
