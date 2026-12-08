import { describe, expect, it } from 'vitest';
import { monthStandard, rankAlpMonth, type BoardRow } from '../src/team/board';
import type { SaleRecord } from '../src/rules/results';

const TZ = 'America/New_York';
const sale = (at: string, alp: number, alpType = 'Standard', prodAt?: string) =>
  ({ at: Date.parse(at), alp, alpType, ...(prodAt ? { prodAt: Date.parse(prodAt) } : {}) }) as unknown as SaleRecord;

describe('monthly ALP board', () => {
  it('adds up Standard sales in the production month only', () => {
    const now = Date.parse('2026-12-08T22:00:00Z');
    const m = monthStandard([
      sale('2026-11-30T15:00:00Z', 1000),            // December production starts 11/30
      sale('2026-12-05T15:00:00Z', 500),
      sale('2026-12-06T15:00:00Z', 900, 'Trial'),     // trial doesn't count
      sale('2026-11-20T15:00:00Z', 700),             // November
      sale('2026-11-25T15:00:00Z', 300, 'Standard', '2026-12-02T17:00:00Z'),   // moved into December
    ], now, TZ);
    expect(m).toEqual({ mo: 202612, mstd: 1800, mstdN: 3 });
  });

  it('ranks this month only, highest first', () => {
    const r = (agent: string, mo: number, mstd: number) => ({ agent, name: agent, day: 0, dials: 0, connects: 0, booked: 0, at: 0, mo, mstd, mstdN: 1 }) as BoardRow;
    expect(rankAlpMonth([r('a', 202612, 100), r('b', 202612, 400), r('c', 202611, 900), r('d', 202612, 0)], 202612).map(x => x.agent)).toEqual(['b', 'a']);
  });
});
