import { describe, it, expect } from 'vitest';
import { weekCompare, monthCompare, yearSeries, pace, prevMonthLine } from '../src/home/exec';
import { zoned } from '../src/rules/time';
const TZ = 'America/New_York';
const at = (y: number, m: number, d: number, h = 12) => zoned(y, m, d, h, 0, TZ);
const s = (y: number, m: number, d: number, alp: number, trial = false) => ({ at: at(y, m, d), alp, trial });

describe('weekCompare', () => {
  const sales = [s(2026, 12, 14, 1000), s(2026, 12, 16, 500, true), s(2026, 12, 20, 200), s(2026, 12, 7, 300), s(2026, 12, 13, 999), s(2026, 12, 21, 50)];
  it('Mon Dec 14 to Sun Dec 20 vs Dec 7 to 13', () => {
    const w = weekCompare(sales, at(2026, 12, 20, 22), TZ);
    expect(w.days).toBe(7); expect(w.partial).toBe(false);
    expect(w.cur).toEqual({ alp: 1700, std: 1200, trial: 500, sales: 3 });
    expect(w.prev.alp).toBe(1299);
    expect(w.byDay[2]).toMatchObject({ trial: 500, sales: 1 });
  });
  it('a partial week compares the same weekdays only', () => {
    const w = weekCompare(sales, at(2026, 12, 16, 9), TZ);
    expect(w.days).toBe(3); expect(w.partial).toBe(true);
    expect(w.cur.alp).toBe(1500); expect(w.prev.alp).toBe(300);
  });
  it('zero baseline gives no percent', () => {
    const w = weekCompare([s(2026, 12, 21, 50)], at(2026, 12, 21, 15), TZ);
    expect(w.pct).toBeNull(); expect(w.diff).toBe(50);
  });
  it('a daylight saving week still has 7 days', () => {
    const w = weekCompare([s(2026, 11, 1, 100), s(2026, 11, 2, 100)], at(2026, 11, 1, 20), TZ);   // DST ends Sun Nov 1
    expect(w.days).toBe(7); expect(w.cur.alp).toBe(100); expect(w.byDay.at(-1)!.std).toBe(100);
  });
});

describe('monthCompare', () => {
  const sales = [s(2026, 11, 20, 100), s(2026, 11, 21, 7777), s(2026, 11, 30, 400), s(2026, 12, 20, 50), s(2026, 11, 1, 25)];
  it('Dec (from Nov 30) through Dec 20 vs Nov 1 through Nov 20, not 21', () => {
    const m = monthCompare(sales, at(2026, 12, 20, 21), TZ);
    expect(m.cur.alp).toBe(450); expect(m.prev.alp).toBe(125);
    expect(m.prevThrough).toBe(zoned(2026, 11, 20, 0, 0, TZ));
    expect(m.known).toBe(true);
  });
  it('January spillover day 1 (Dec 21) vs December after one day', () => {
    const m = monthCompare(sales, at(2026, 12, 21, 10), TZ);
    expect(m.label).toBe('January'); expect(m.prevLabel).toBe('December');
    expect(m.prev.alp).toBe(400);   // Nov 30 only
  });
  it('the 31st clamps to a 30-day month', () => {
    const m = monthCompare([s(2026, 4, 30, 10), s(2026, 5, 31, 5)], at(2026, 5, 31, 12), TZ);
    expect(m.prevThrough).toBe(zoned(2026, 4, 30, 0, 0, TZ)); expect(m.prev.alp).toBe(10);
  });
  it('no earlier data means unknown, not $0', () => {
    const m = monthCompare([s(2026, 12, 5, 10)], at(2026, 12, 20), TZ);
    expect(m.known).toBe(false); expect(m.pct).toBeNull();
  });
  it('compare line covers last month by day', () => {
    const l = prevMonthLine(sales, at(2026, 12, 20), TZ);
    expect(l).toHaveLength(29); expect(l[19].total).toBe(125); expect(l.at(-1)!.total).toBe(7902);
  });
});

describe('yearSeries', () => {
  it('2026 so far, months before Dispatch marked', () => {
    const y = yearSeries([s(2026, 11, 27, 100), s(2026, 12, 3, 200, true)], at(2026, 12, 20), TZ, at(2026, 11, 27));
    expect(y.y).toBe(2026); expect(y.ytd).toEqual({ alp: 300, std: 100, trial: 200, sales: 2 });
    expect(y.months[9].before).toBe(true); expect(y.months[10].before).toBe(false);
    expect(y.months[11].alp).toBe(200); expect(y.daysLeft).toBe(1);   // 2027 starts Dec 21
  });
  it('on Dec 21 the year is 2027', () => {
    const y = yearSeries([], at(2026, 12, 21), TZ, null);
    expect(y.y).toBe(2027); expect(y.elapsedDays).toBe(1); expect(y.months[0].future).toBe(false); expect(y.months[1].future).toBe(true);
  });
});

describe('pace', () => {
  it('ahead, with daily need', () => {
    const p = pace(20000, 13860, 21, 32, 12)!;
    expect(Math.round(p.expected)).toBe(13125); expect(Math.round(p.ahead)).toBe(735); expect(p.toGo).toBe(6140);
    expect(Math.round(p.dailyNeed)).toBe(512);
  });
  it('over goal shows a surplus', () => expect(pace(1000, 1250, 5, 30, 25)!.surplus).toBe(250));
  it('no goal = no pace', () => expect(pace(0, 500, 3, 30, 27)).toBeNull());
});

describe('year-end comparison', () => {
  it('keeps prior days on January 1 and resumes calendar dates as they catch up', () => {
    const sales = [s(2026, 12, 8, 150), s(2026, 12, 11, 30)];
    const run = (day: number) => monthCompare(sales, at(2027, 1, day), TZ);
    const end = monthCompare(sales, at(2026, 12, 31), TZ);
    expect(end.opening).toBe(true);
    expect(run(1).prevThrough).toBe(end.prevThrough);
    expect(run(1).carry).toBe(true);
    expect(run(1).prev.alp).toBe(150);
    expect(run(11).carry).toBe(false);
    expect(run(11).prev.alp).toBe(180);
    expect(run(20).prevThrough).toBe(at(2026, 12, 20, 0));
  });
});
