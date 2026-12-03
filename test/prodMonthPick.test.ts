import { describe, expect, it } from 'vitest';
import { monthChoices, prodMonth } from '../src/rules/prodMonth';
import { pAt } from '../src/rules/results';

const tz = 'America/New_York';
describe('a sale counting for another month', () => {
  it('moves a November sale into December production', () => {
    const sold = Date.UTC(2026, 10, 20, 18);   // Nov 20
    const ch = monthChoices(sold, tz);
    expect(ch.map(c => c.key)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    const dec = ch[2];
    expect(prodMonth(pAt({ at: sold, prodAt: dec.prodAt }), tz).label).toBe('December');
    expect(prodMonth(pAt({ at: sold }), tz).label).toBe('November');
  });
  it('moves a sale back a month', () => {
    const sold = Date.UTC(2026, 11, 3, 18);
    const nov = monthChoices(sold, tz)[0];
    expect(prodMonth(nov.prodAt!, tz).label).toBe('November');
  });
});
