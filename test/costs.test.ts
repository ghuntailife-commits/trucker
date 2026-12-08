import { describe, expect, it } from 'vitest';
import { cleanBills, moneyMetrics, periods, project, sumAi, sumReport, totals, type Line } from '../src/costs/costs';

const at = (s: string) => Date.parse(s);

describe('costs', () => {
  it('works out the periods in Eastern time', () => {
    const p = periods(at('2026-12-08T14:00:00Z'));
    expect(new Date(p.today).toISOString()).toBe('2026-12-08T05:00:00.000Z');
    expect(new Date(p.month).toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(new Date(p.next).toISOString()).toBe('2027-01-01T05:00:00.000Z');
    expect(new Date(p.last).toISOString()).toBe('2026-11-01T04:00:00.000Z');   // daylight time still on Nov 1
    expect([p.todayKey, p.monthKey, p.lastKey, p.daysInMonth]).toEqual(['2026-12-08', '2026-12', '2026-11', 31]);
    const jan = periods(at('2027-01-03T12:00:00Z'));
    expect(jan.lastKey).toBe('2026-12');
  });

  it('projects the month at the pace so far', () => {
    const now = at('2026-12-16T17:00:00Z');   // halfway through December (Eastern)
    expect(project(100, now)).toBeCloseTo(200, 0);
    expect(project(null, now)).toBeNull();
    expect(project(5, at('2026-12-01T05:10:00Z'))).toBeLessThan(500);   // first minutes of the month do not explode
  });

  it('adds up only the money in a Telnyx report', () => {
    expect(moneyMetrics(['count', 'cost', 'billed_sec', 'customer_carrier_fee', 'parts'])).toEqual(['cost', 'customer_carrier_fee']);
    expect(sumReport([{ cost: 0.012, customer_carrier_fee: 0.003, count: 8 }, { cost: '0.021' }], ['cost', 'customer_carrier_fee'])).toBeCloseTo(0.036, 4);
  });

  it('adds up Claude by day', () => {
    const days: { day: string; by: Record<string, { usd?: number }> }[] = [{ day: '2026-12-08', by: { 'Call notes': { usd: 1.25 }, Coaching: { usd: 0.5 } } }, { day: '2026-11-30', by: { Other: { usd: 3 } } }];
    expect(sumAi(days, d => d.startsWith('2026-12'))).toBe(1.75);
    expect(sumAi(days, d => d.startsWith('2026-11'))).toBe(3);
  });

  it('cleans the monthly bills and totals the month', () => {
    expect(cleanBills([{ name: ' Vercel ', usd: '20' }, { name: '', usd: 5 }, { name: 'Bad', usd: 'x' }, { name: 'Neg', usd: -1 }])).toEqual([{ name: 'Vercel', usd: 20 }]);
    expect(cleanBills('nope')).toEqual([]);
    const lines: Line[] = [
      { key: 'twilio', label: 'Twilio', today: 10, month: 100, lastMonth: 300 },
      { key: 'telnyx', label: 'Telnyx', today: null, month: null, lastMonth: null },
    ];
    const t = totals(lines, [{ name: 'Vercel', usd: 20 }], at('2026-12-16T17:00:00Z'));
    expect(t.today).toBe(10);
    expect(t.usage).toBe(100);
    expect(t.fixed).toBe(20);
    expect(t.projected).toBeCloseTo(220, 0);
    expect(t.lastMonth).toBe(300);
  });
});
