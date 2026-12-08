import { describe, expect, it } from 'vitest';
import { monthStandard, rankAlpMonth, rankMonth, type BoardRow } from '../src/team/board';
import type { SaleRecord } from '../src/rules/results';

const TZ = 'America/New_York';
const sale = (at: string, alp: number, alpType = 'Standard', prodAt?: string) =>
  ({ at: Date.parse(at), alp, alpType, ...(prodAt ? { prodAt: Date.parse(prodAt) } : {}) }) as unknown as SaleRecord;

describe('monthly ALP board', () => {
  it('adds up Standard and trial ALP in the production month only', () => {
    const now = Date.parse('2026-12-08T22:00:00Z');
    const m = monthStandard([
      sale('2026-11-30T15:00:00Z', 1000),            // December production starts 11/30
      sale('2026-12-05T15:00:00Z', 500),
      sale('2026-12-06T15:00:00Z', 900, 'Trial'),     // trial counts, like the month on Home
      sale('2026-11-20T15:00:00Z', 700),             // November
      sale('2026-11-25T15:00:00Z', 300, 'Standard', '2026-12-02T17:00:00Z'),   // moved into December
    ], now, TZ);
    expect(m).toEqual({ mo: 202612, mstd: 2700, mstdN: 4 });
  });

  it('ranks this month only, highest first', () => {
    const r = (agent: string, mo: number, mstd: number) => ({ agent, name: agent, day: 0, dials: 0, connects: 0, booked: 0, at: 0, mo, mstd, mstdN: 1 }) as BoardRow;
    expect(rankAlpMonth([r('a', 202612, 100), r('b', 202612, 400), r('c', 202611, 900), r('d', 202612, 0)], 202612).map(x => x.agent)).toEqual(['b', 'a']);
  });

  it('ranks by other metrics, close rate only with 3+ presentations', () => {
    const r = (agent: string, x: Partial<BoardRow>) => ({ agent, name: agent, day: 0, dials: 0, connects: 0, booked: 0, at: 0, mo: 202612, ...x }) as BoardRow;
    const rows = [r('a', { mpres: 10, msold: 3, mstd: 500 }), r('b', { mpres: 4, msold: 2, mstd: 100 }), r('c', { mpres: 2, msold: 2, mstd: 900 })];
    expect(rankMonth(rows, 202612, 'pres').map(x => x.agent)).toEqual(['a', 'b', 'c']);
    expect(rankMonth(rows, 202612, 'close').map(x => x.agent)).toEqual(['b', 'a']);
  });
});
