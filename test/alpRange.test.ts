import { describe, it, expect } from 'vitest';
import { alpRange, dayStart } from '../src/home/alpRange';
const TZ = 'America/New_York';
const at = (iso: string, h = 12) => dayStart(iso, TZ)! + h * 3_600_000;

describe('alpRange', () => {
  const sales = [
    { at: at('2026-11-10'), alp: 500, trial: false },   // previous period
    { at: at('2026-11-20'), alp: 1000, trial: false },
    { at: at('2026-11-20', 15), alp: 300, trial: true },
    { at: at('2026-12-05'), alp: 700, trial: false },
    { at: at('2026-12-25'), alp: 999, trial: false },   // outside
  ];
  it('totals the range and splits standard and trial', () => {
    const r = alpRange(sales, '2026-11-15', '2026-12-10', at('2026-12-20'), TZ)!;
    expect(r.days).toBe(26);
    expect([r.std, r.trial, r.sales]).toEqual([1700, 300, 3]);
    expect(r.shown).toHaveLength(26);
    expect(r.shown[5]).toEqual({ std: 1000, trial: 300, daySales: 2, dayAlp: 1300 });
    expect(r.shown.at(-1)!.std).toBe(1700);
    expect(r.prev).toBe(500);
  });
  it('stops drawing at today and swaps reversed dates', () => {
    const r = alpRange(sales, '2026-12-31', '2026-12-01', at('2026-12-10'), TZ)!;
    expect(r.days).toBe(31);
    expect(r.shown).toHaveLength(10);
    expect(r.std).toBe(1699);
  });
  it('rejects a bad date', () => expect(alpRange(sales, '', '2026-12-01', 0, TZ)).toBeNull());
});
