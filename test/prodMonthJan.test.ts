import { describe, it, expect } from 'vitest';
import { prodMonth } from '../src/rules/prodMonth';
import { zoned } from '../src/rules/time';
const TZ = 'America/New_York';
describe('January 2027 starts Dec 21, 2026', () => {
  it('Dec 20 is the last day of December', () => {
    const pm = prodMonth(zoned(2026, 12, 20, 23, 0, TZ), TZ);
    expect(pm.label).toBe('December');
    expect(pm.next).toBe(zoned(2026, 12, 21, 0, 0, TZ));
    expect(Math.round((pm.next - pm.start) / 86_400_000)).toBe(21);
  });
  it('Dec 21 is January', () => {
    const pm = prodMonth(zoned(2026, 12, 21, 9, 0, TZ), TZ);
    expect([pm.y, pm.m, pm.label, pm.day]).toEqual([2027, 1, 'January', 1]);
    expect(pm.start).toBe(zoned(2026, 12, 21, 0, 0, TZ));
    expect(pm.next).toBe(zoned(2027, 2, 1, 0, 0, TZ));
  });
  it('Jan 15 is still January', () => {
    expect(prodMonth(zoned(2027, 1, 15, 12, 0, TZ), TZ).label).toBe('January');
  });
});
