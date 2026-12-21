import { describe, it, expect } from 'vitest';
import { dialStreak, weekAhead } from '../src/home/glance';
import { zoned } from '../src/rules/time';
const TZ = 'America/New_York';
const at = (m: number, d: number, h = 12) => zoned(2026, m, d, h, 0, TZ);
describe('dialStreak', () => {
  it('counts workdays in a row and skips Sundays', () => {
    // Tue 12/22 now; dialed Mon 21, Sat 19, Fri 18 (Sun 20 off)
    expect(dialStreak([at(12, 21), at(12, 19), at(12, 18)], at(12, 22, 9), TZ)).toEqual({ days: 3, today: false });
    expect(dialStreak([at(12, 22, 8), at(12, 21)], at(12, 22, 9), TZ)).toEqual({ days: 2, today: true });
    expect(dialStreak([at(12, 19)], at(12, 22, 9), TZ).days).toBe(0);
  });
});
describe('weekAhead', () => {
  it('lists 5 days without Sunday and counts appointments', () => {
    const w = weekAhead([at(12, 19, 18), at(12, 21, 10), at(12, 21, 15)], at(12, 18, 9), TZ);
    expect(w.map(d => d.label)).toEqual(['Today', 'Sat', 'Mon', 'Tue', 'Wed']);
    expect(w.map(d => d.count)).toEqual([0, 1, 2, 0, 0]);
  });
});
