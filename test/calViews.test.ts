import { describe, expect, it } from 'vitest';
import { calRange, addMonths, searchCalendar } from '../src/calendar/views';
import { TAGS } from '../src/rules/tags';
const tz = 'America/New_York', ET = (m: number, d: number, h = 12) => Date.UTC(2026, m - 1, d, h + 5);
describe('calendar views', () => {
  it('day, week and month ranges', () => {
    expect(calRange('day', ET(12, 2), tz).days).toHaveLength(1);
    const w = calRange('grid', ET(12, 2), tz); expect(w.days).toHaveLength(7); expect(w.start).toBe(Date.UTC(2026, 10, 30, 5));   // Mon Nov 30
    const m = calRange('month', ET(12, 15), tz); expect(m.days).toHaveLength(42); expect(m.start).toBe(Date.UTC(2026, 10, 30, 5));
  });
  it('adds months without spilling over', () => {
    expect(addMonths(ET(1, 31), 1, tz)).toBe(Date.UTC(2026, 1, 28, 5));
  });
  it('searches appointments and events (made-up contact)', () => {
    const cs = [{ id: 'a', first: 'Pat', last: 'Union', company: 'Lonestar Freight', phone: '(270) 555-0141', tag: TAGS.scheduled, callAt: ET(12, 3) }] as never;
    expect(searchCalendar('lonestar', cs, [], ET(12, 1))[0].id).toBe('a');
    expect(searchCalendar('team', cs, [{ id: 'e', title: 'Team meeting', start: ET(12, 4) }], ET(12, 1))[0].kind).toBe('event');
  });
});
