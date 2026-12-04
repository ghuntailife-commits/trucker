import { describe, it, expect } from 'vitest';
import { realBookings, funnel } from '../src/reports/results';
import type { LogEvent } from '../src/rules/types';

const T = 'SCHEDULED PRESO- MAKE SURE TO UPDATE IF THEY SHOW UP OR NOT';
const tag = (contactId: string, at: number) => ({ kind: 'Tag', tag: T, at, contactId, first: 'Test', last: 'Person', list: 'L', phone: '555-000-0000', count: 1, dials: 1, reach: true }) as unknown as LogEvent;
const H = 3_600_000;

describe('bookings count once per contact', () => {
  it('moving an appointment twice right after booking is one booking', () => {
    const log = [tag('a', 0), tag('a', 2 * 60_000), tag('a', 2.5 * 60_000), tag('b', 5 * 60_000)];
    expect(realBookings(log).size).toBe(2);
    expect(funnel(log, [], { from: -1, to: H, label: '' }).scheduled).toBe(2);
  });
  it('booking the same contact again days later counts again', () => {
    expect(realBookings([tag('a', 0), tag('a', 48 * H)]).size).toBe(2);
  });
});

describe('called into that no-showed', () => {
  const t = (contactId: string, at: number, tg: string) => ({ ...(tag(contactId, at) as object), tag: tg }) as unknown as LogEvent;
  it('is not counted as called into once marked a no-show', () => {
    const CI = 'CALLED INTO PRESENTATION - COLD CALL THAT WAS PRESENTED TO IMMEDIATELY';
    const log = [t('a', 0, CI), t('b', 60_000, CI), t('a', 30 * 60_000, 'NO SHOWED A SCHEDULED PRESENTATION, MAKE PINK IF YOU ARE IN CONTACT')];
    const f = funnel(log, [], { from: -1, to: H, label: '' });
    expect(f.calledInto).toBe(1);
    expect(f.noShows).toBe(1);
  });
});
