import { describe, expect, it } from 'vitest';
import { prodMonth } from '../src/rules/prodMonth';
const tz = 'America/New_York', ET = (m: number, d: number, h = 12) => Date.UTC(2026, m - 1, d, h + 5);
describe('production months', () => {
  it('Nov 30, 2026 counts for December', () => {
    expect(prodMonth(ET(11, 30), tz).label).toBe('December');
    expect(prodMonth(ET(11, 29), tz).label).toBe('November');
    expect(prodMonth(ET(12, 1), tz).start).toBe(Date.UTC(2026, 10, 30, 5));
    expect(prodMonth(ET(11, 15), tz).next).toBe(Date.UTC(2026, 10, 30, 5));
  });
  it('other months start on the 1st', () => {
    expect(prodMonth(ET(10, 31), tz).label).toBe('October');
    expect(prodMonth(Date.UTC(2027, 0, 1, 12), tz).label).toBe('January');
  });
});
