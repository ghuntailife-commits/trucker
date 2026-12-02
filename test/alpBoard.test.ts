import { describe, expect, it } from 'vitest';
import { rankAlp, weekKey, weekStandard, type BoardRow } from '../src/team/board';
import type { SaleRecord } from '../src/rules/results';

const TZ = 'America/New_York';
const at = (s: string) => Date.parse(s);
describe('weekly ALP board', () => {
  it('weeks start Monday, Eastern', () => {
    expect(weekKey(at('2026-12-02T22:00:00Z'), TZ)).toBe(20261130);   // Wed
    expect(weekKey(at('2026-12-07T04:30:00Z'), TZ)).toBe(20261130);   // Sun 11:30 PM ET
    expect(weekKey(at('2026-12-07T05:30:00Z'), TZ)).toBe(20261207);   // Mon 12:30 AM ET
  });
  it('counts only this week’s Standard sales', () => {
    const s = (when: string, alpType: 'Standard' | 'Trial', alp: number) => ({ at: at(when), alpType, alp } as SaleRecord);
    expect(weekStandard([s('2026-12-01T15:00:00Z', 'Standard', 1200), s('2026-12-02T15:00:00Z', 'Trial', 900), s('2026-11-29T15:00:00Z', 'Standard', 500),
      s('2026-12-02T16:00:00Z', 'Standard', 300.5)], at('2026-12-02T22:00:00Z'), TZ)).toEqual({ std: 1500.5, stdN: 2 });
  });
  it('ranks by Standard ALP, this week only', () => {
    const r = (agent: string, wk: number, std: number) => ({ agent, name: agent, day: 0, dials: 0, connects: 0, booked: 0, at: 0, wk, std, stdN: 1 } as BoardRow);
    expect(rankAlp([r('a', 20261130, 500), r('b', 20261130, 900), r('c', 20261123, 5000), r('d', 20261130, 0)], 20261130).map(x => x.agent)).toEqual(['b', 'a']);
  });
});
