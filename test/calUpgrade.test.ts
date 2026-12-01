// Calendar upgrade (George, 2026-12-01): colors, booking link, team calendar, custom reminders. Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { TAGS } from '../src/rules/tags';
import { colorFor, colorKindOf, hexOf, agentColor, inkOn, DEFAULT_KIND, GOOGLE_COLOR, PALETTE } from '../src/calendar/colors';
import { applyBooking, checkForm, openSlots, takenTimes, newToken } from '../src/calendar/booking';
import { teamRows, teamAllowed } from '../src/calendar/team';
import { calRange } from '../src/calendar/views';
import { dueReminders, alertDue } from '../app/ui/reminders';
import { parts } from '../src/rules/time';

describe('colors', () => {
  it('an event keeps its own color, else its kind, else the default', () => {
    expect(colorFor({}, 'appt')).toBe(hexOf(DEFAULT_KIND.appt));
    expect(colorFor({ kinds: { appt: 'tomato' } }, 'appt', 'a1')).toBe(hexOf('tomato'));
    expect(colorFor({ kinds: { appt: 'tomato' }, events: { a1: 'sage' } }, 'appt', 'a1')).toBe(hexOf('sage'));
    expect(colorFor({}, 'mine', 'm1', 'grape')).toBe(hexOf('grape'));
    expect(colorKindOf({ kind: 'appt', label: 'Confirmed' })).toBe('confirmed');
    expect(Object.keys(GOOGLE_COLOR).sort()).toEqual(PALETTE.map(p => p.id).sort());
  });
  it('team colors stay with the agent; text reads on solid blocks', () => {
    expect(agentColor({}, ['a', 'b'], 'b')).not.toBe(agentColor({}, ['a', 'b'], 'a'));
    expect(agentColor({ agents: { b: 'tomato' } }, ['a', 'b'], 'b')).toBe(hexOf('tomato'));
    expect(inkOn(hexOf('banana'))).toBe('#1f1f1f');
    expect(inkOn(hexOf('blueberry'))).toBe('#ffffff');
  });
  it('the week can start on Sunday', () => {
    const r = calRange('grid', et(25, 12), TZ, 0);
    expect(parts(r.days[0], TZ).wd).toBe(0);
    expect(parts(calRange('grid', et(25, 12), TZ).days[0], TZ).wd).toBe(1);
  });
});

describe('booking link', () => {
  const hours = { start: 9 * 60, end: 12 * 60, days: [1, 2, 3, 4, 5] };
  const now = et(23, 8);   // Monday 8 AM
  it('offers open half hours inside working hours, after the notice, skipping taken and busy time', () => {
    const taken = takenTimes([contact({ tag: TAGS.scheduled, callAt: et(23, 10) }), contact({ tag: '', callAt: et(23, 11) })], now);
    const open = openSlots({ now, tz: TZ, hours, days: 1, notice: 2, taken, busy: [{ start: et(23, 11), len: 30 * 60_000 }] });
    expect(open.filter(t => t < et(24, 0))).toEqual([et(23, 10, 30), et(23, 11, 30)]);
    expect(open.filter(t => t >= et(24, 0))).toHaveLength(6);
  });
  it('books an existing contact by phone, or adds a new one', () => {
    const c = contact({ first: 'Pat', phone: '5555550123', tag: TAGS.callback, callAt: et(20, 9) });
    const r = applyBooking([c], { at: et(24, 10), first: 'P', last: '', phone: '(555) 555-0123' }, now, TZ, 'n1');
    expect(r.changed).toMatchObject({ id: c.id, tag: TAGS.scheduled, callAt: et(24, 10) });
    expect(r.changed!.notes).toMatch(/Booked online for/);
    const r2 = applyBooking([c], { at: et(24, 10), first: 'Sam', last: 'Doe', phone: '555-555-0199', email: 'sam@example.com' }, now, TZ, 'n1');
    expect(r2.added).toMatchObject({ id: 'n1', first: 'Sam', list: 'Booked online', tag: TAGS.scheduled, email: 'sam@example.com' });
  });
  it('checks the form and the time', () => {
    expect(checkForm({ first: 'Sam', phone: '5555550199', at: 5 }, [5])).toBe('');
    expect(checkForm({ first: 'Sam', phone: '555', at: 5 }, [5])).toMatch(/phone/);
    expect(checkForm({ first: 'Sam', phone: '5555550199', at: 6 }, [5])).toMatch(/taken/);
    expect(newToken()).toMatch(/^[a-z0-9]{10}$/);
  });
});

describe('team calendar', () => {
  it('only booked appointments and callbacks in range', () => {
    const rows = teamRows('austin', [contact({ first: 'A', tag: TAGS.scheduled, callAt: et(24, 10) }), contact({ tag: TAGS.callback, callAt: et(24, 11) }),
      contact({ tag: '', callAt: et(24, 12) }), contact({ tag: TAGS.scheduled, callAt: et(30, 12) })], et(23, 0), et(28, 0));
    expect(rows.map(r => r.k)).toEqual(['appt', 'callback']);
  });
  it('a lead sees only their agents, an agent nobody', () => {
    const agents = [{ id: 'a', leadId: 'l' }, { id: 'b', leadId: 'x' }, { id: 'l', leadId: null }];
    expect(teamAllowed({ id: 'l', role: 'lead' }, agents, ['a', 'b'])).toEqual(['a']);
    expect(teamAllowed({ id: 'g', role: 'admin' }, agents, ['a', 'b'])).toEqual(['a', 'b']);
    expect(teamAllowed({ id: 'a', role: 'agent' }, agents, ['b'])).toEqual([]);
  });
});

describe('custom reminders', () => {
  it('one card at a time: the latest alert that has passed', () => {
    const at = et(24, 15);
    expect(alertDue(at, [10, 60], et(24, 13, 30))).toBeNull();
    expect(alertDue(at, [10, 60], et(24, 14, 5))).toBe(60);
    expect(alertDue(at, [10, 60], et(24, 14, 55))).toBe(10);
    expect(alertDue(at, [10, 60], et(24, 15, 20))).toBeNull();
  });
  it('appointments use the chosen alerts; own events remind too', () => {
    const ap = contact({ tag: TAGS.scheduled, callAt: et(24, 15) });
    expect(dueReminders([ap], et(24, 14, 5), [60]).map(r => r.early)).toEqual([60]);
    expect(dueReminders([ap], et(24, 14, 5))).toEqual([]);
    const ev = { id: 'e1', title: 'Team meeting', start: et(24, 16), alerts: [15] };
    expect(dueReminders([], et(24, 15, 50), [10], [ev]).map(r => r.kind)).toEqual(['event']);
  });
});
