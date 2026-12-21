import { describe, it, expect } from 'vitest';
import { rankMonth, monthTotal, type BoardRow } from '../src/team/board';
const row = (i: number, alp: number): BoardRow => ({ agent: `a${i}`, name: `A${i}`, day: 0, dials: 0, connects: 0, booked: 0, at: 0, mo: 202612, mstd: alp, mstdN: 1, mpres: 3, msold: 1 } as BoardRow);
describe('monthTotal', () => {
  it('totals every ranked agent, not just the top 10', () => {
    const ranked = rankMonth(Array.from({ length: 11 }, (_, i) => row(i, 110 - i * 10)), 202612, 'alp');
    expect(ranked.slice(0, 10).reduce((a, r) => a + (r.mstd ?? 0), 0)).toBe(650);
    expect(monthTotal(ranked, 'alp')).toBe(660);
  });
  it('never sums close rates', () => { expect(monthTotal([row(1, 10)], 'close')).toBeNull(); });
});
