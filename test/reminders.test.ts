import { describe, expect, it } from 'vitest';
import { contact, et, MIN } from './helpers';
import { TAGS } from '../src/rules/tags';
import { DEFAULT_REMINDERS, dueReminders, dueAt, pruneState, type RemState } from '../src/reminders/plan';

const ALL = { confirmTomorrow: true, confirmToday: true, hour: true };
const booked = (at: number, over = {}) => contact({ tag: TAGS.scheduled, callAt: at, zone: 'CT', state: 'TX', ...over });
const st = (): RemState => ({ sent: {}, seen: {} });
const run = (cs: ReturnType<typeof contact>[], now: number, s: RemState, on = DEFAULT_REMINDERS, firstRun = false) =>
  dueReminders({ contacts: cs, now, on, state: s, agentName: 'George', firstRun });

describe('automatic appointment reminders', () => {
  // Nov 20 2026, appointment 3 PM Central = 4 PM Eastern
  const appt = et(20, 16);
  it('night before goes out at 6 PM the contact\'s time, in their time zone', () => {
    const c = booked(appt), s = st();
    run([c], et(18, 12), s);                          // first seen two days before
    expect(run([c], et(19, 18, 30), s)).toEqual([]);   // 5:30 PM CT: not yet
    const out = run([c], et(19, 19, 5), s);            // 6:05 PM CT
    expect(out.map(x => x.kind)).toEqual(['confirmTomorrow']);
    expect(out[0].body).toContain('tomorrow at 3:00 PM CT');
    expect(dueAt('confirmTomorrow', appt, 'America/Chicago')).toBe(et(19, 19));
  });
  it('never twice, and the hour-before one follows', () => {
    const c = booked(appt), s = st();
    run([c], et(18, 12), s);
    for (const x of run([c], et(19, 19, 5), s)) s.sent[x.key] = 1;
    expect(run([c], et(19, 19, 15), s)).toEqual([]);
    const h = run([c], et(20, 15, 2), s);
    expect(h.map(x => x.kind)).toEqual(['hour']);
    expect(h[0].body).toContain('3:00 PM CT');
  });
  it('skips the night one right after booking and outside 8 AM to 9 PM their time', () => {
    const c = booked(appt), s = st();
    run([c], et(19, 17), s);                          // booked 4 PM CT, two hours before the night reminder
    expect(run([c], et(19, 19, 5), s)).toEqual([]);
    const early = booked(et(21, 9)), s2 = st();          // 8 AM CT: hour-before would be 7 AM CT
    run([early], et(19, 12), s2);
    expect(run([early], et(21, 8, 2), s2)).toEqual([]);
  });
  it('morning-of only for afternoon appointments, skipped when confirmed; existing bookings count on the first run', () => {
    const c = booked(appt), s = st();
    expect(run([c], et(20, 10, 5), s, ALL, true).map(x => x.kind)).toEqual(['confirmToday']);
    const ok = booked(appt, { confirmedAt: et(19, 20) }), s2 = st();
    expect(run([ok], et(20, 10, 5), s2, ALL, true)).toEqual([]);
    expect(dueAt('confirmToday', et(20, 11), 'America/Chicago')).toBeNull();
  });
  it('only booked contacts with a number; old records are dropped', () => {
    const s = st();
    expect(run([contact({ callAt: appt }), booked(appt, { phone: '', backup: '' })], et(19, 19, 5), s, DEFAULT_REMINDERS, true)).toEqual([]);
    s.sent[`x|${et(1, 12)}|hour`] = 1; s.sent[`y|${appt}|hour`] = 1;
    expect(Object.keys(pruneState(s, et(19, 12)).sent)).toEqual([`y|${appt}|hour`]);
    expect(MIN).toBe(60_000);
  });
});
