import { expect, it } from 'vitest';
import { productionWindow } from '../src/rules/prodMonth';
import { zoned } from '../src/rules/time';
import { moveDay } from '../src/calendar/moveDay';
const tz = 'America/New_York';
const t = (m: number, d: number, h = 0, min = 0) => zoned(2026, m, d, h, min, tz);
it('travels from the push month back through the shortened period and returns to live', () => {
  const now = t(12, 21), jan = productionWindow(now, null, tz);
  expect(jan).toMatchObject({ title: 'January 2027', current: true, days: 42 });
  const dec = productionWindow(now, jan.prevStart, tz);
  expect(dec).toMatchObject({ title: 'December 2026', start: t(11, 30), next: now, days: 21, current: false });
  expect(productionWindow(now, dec.next, tz)).toEqual(jan);
  expect(productionWindow(now, dec.prevStart, tz).title).toBe('November 2026');
});
it('accepts another agency-defined opening without a UI exception', () => {
  const custom = { '2026-05': '2026-04-18' };
  expect(productionWindow(t(4, 18), null, tz, custom).title).toBe('May 2026');
  expect(productionWindow(t(4, 18), t(4, 17), tz, custom).next).toBe(t(4, 18));
});
it('preserves local booking hours and rejects skipped times', () => {
  expect(moveDay(t(3, 7, 9, 30), t(3, 9), tz)).toBe(t(3, 9, 9, 30));
  expect(moveDay(t(3, 7, 2, 30), t(3, 8), tz)).toBeNull();
  expect(moveDay(t(10, 31, 16, 30), t(11, 2), tz)).toBe(t(11, 2, 16, 30));
  expect(productionWindow(t(3, 9), null, tz).day).toBe(9);
});
