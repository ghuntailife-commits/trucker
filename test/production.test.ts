import { describe, expect, it } from 'vitest';
import { production, buckets } from '../src/reports/production';
import { rangeFor } from '../src/reports/results';
import { TAGS } from '../src/rules/tags';
import type { SaleRecord } from '../src/rules/results';
import type { LogEvent } from '../src/rules/types';
const tz = 'America/New_York';
const time = (day: string) => Date.parse(day + 'T12:00:00-05:00');
const date = time('2026-12-22');
const range = rangeFor('month', date, tz);
const sale = (attr: Partial<SaleRecord> = {}) =>
  ({ at: date, alpType: 'Standard', alp: 10.1, contactId: 'a', ...attr }) as SaleRecord;
describe('Production dashboard', () => {
  it('uses the credited month, including a close moved across the January boundary', () => {
    const x = production(
      [
        sale({ at: range.from - 1 }),
        sale({ at: range.from - 1, prodAt: range.from }),
        sale({ at: range.to }),
      ],
      [],
      range,
    );
    expect(range.from).toBe(Date.parse('2026-12-21T05:00:00Z'));
    expect(x.closes).toBe(1);
    expect(x.activity.sold).toBe(1);
  });
  it('counts the household once and keeps excluded policies out of ALP', () => {
    const x = production(
      [
        sale(),
        sale({ spouse: true, alpType: 'Trial', alp: 0.2 }),
        sale({ alp: 0, noProd: { alp: 55, at: date } }),
      ],
      [],
      range,
    );
    expect(x).toMatchObject({ policies: 3, closes: 2, excluded: 1, standard: 10.1, trial: 0.2, total: 10.3 });
  });
  it('does not infer referral status from an unknown lead', () => {
    const x = production([sale({ source: 'referral' }), sale()], [], range);
    expect(x.sources.map((g) => g.label).sort()).toEqual(['Referral', 'Unspecified']);
  });
  it('counts moved bookings across a boundary once and keeps agent namespaces separate', () => {
    const tag = (contactId: string, at: number) =>
      ({ contactId, at, kind: 'Tag', tag: TAGS.scheduled }) as LogEvent;
    const x = production(
      [],
      [tag('a:x', range.from - 1), tag('a:x', range.from), tag('b:x', range.from)],
      range,
    );
    expect(x.activity.scheduled).toBe(1);
    expect(x.total).toBe(0);
  });
  it.each(['Day', 'Week', 'Month'] as const)('balances every %s bucket including empty dates', (interval) => {
    const r = { from: time('2026-11-30'), to: range.to, label: 'test' };
    const b = buckets([sale(), sale({ at: r.from }), sale({ at: r.to })], r, interval, tz);
    expect(b.flatMap((x) => x.items)).toHaveLength(2);
    expect(b.reduce((sum, x) => sum + x.total, 0)).toBe(20.2);
    if (interval === 'Month') expect(b.map((x) => x.month)).toEqual(['Dec 2026', 'Jan 2027']);
    if (interval === 'Day') expect(b.filter((x) => !x.policies)).toHaveLength(21);
  });
});
