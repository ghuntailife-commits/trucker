// Calendar engine (2026-12-21): stored lengths, moving and resizing bookings, Google Calendar sync, reminders, undo.
// Made-up contacts only (test/helpers.ts). No real messages, calls or calendar writes.
import { describe, expect, it } from 'vitest';
import { contact, et, TZ, MIN } from './helpers';
import { TAGS } from '../src/rules/tags';
import { zoned } from '../src/rules/time';
import { DEFAULT_MINS, eventMins, holdMins, storedMins, withBooking } from '../src/calendar/duration';
import { moveBooking } from '../src/calendar/reschedule';
import { calendarItems, eventFor } from '../src/calendar/events';
import { hashOf, planSync, sentEnd, type Row, type WantedEvent } from '../src/calendar/google';
import { wantedEvents } from '../src/live/useGoogleCalendar';
import { dueReminders, remKey, type RemRule, type RemState } from '../src/reminders/plan';
import { realBookings } from '../src/reports/results';
import type { Contact } from '../src/rules/types';

const NOW = et(16, 9);                       // Mon 11/16/2026 9:00 AM ET
const appt = (over: Partial<Contact> = {}) => contact({ tag: TAGS.scheduled, callAt: et(18, 14), ...over });
const cb = (over: Partial<Contact> = {}) => contact({ tag: TAGS.callback, callAt: et(18, 15), ...over });

describe('lengths: existing records keep the old defaults', () => {
  it('a booking with no stored length uses 30 / 10 minutes, on Google and on the calendar alike', () => {
    const a = appt(), c = cb();
    expect(storedMins(a)).toBeNull();
    expect(eventMins(a, 'appt')).toBe(30);
    expect(eventMins(c, 'callback')).toBe(10);
    expect(holdMins(a)).toBe(30);
    expect(holdMins(c)).toBe(10);                          // George 2026-12-21: callbacks hold 10, as in Google
    expect(eventFor(a, 'appt', a.callAt!).end - a.callAt!).toBe(30 * MIN);
    expect(eventFor(c, 'callback', c.callAt!).end - c.callAt!).toBe(10 * MIN);
  });
  it('a length stored for an older booking time is ignored (a new booking made elsewhere starts at the default)', () => {
    const a = appt({ callLen: { at: et(10, 14), mins: 60 } });
    expect(storedMins(a)).toBeNull();
    expect(eventMins(a, 'appt')).toBe(30);
  });
  it('bad stored values are ignored', () => {
    expect(storedMins(appt({ callLen: { at: et(18, 14), mins: 0 } }))).toBeNull();
    expect(storedMins(appt({ callLen: { at: et(18, 14), mins: 9999 } }))).toBeNull();
    expect(storedMins(appt({ callLen: { at: et(18, 14), mins: 12.5 } }))).toBeNull();
  });
  it('calendar items carry the hold length', () => {
    const a = appt({ callLen: { at: et(18, 14), mins: 60 } }), c = cb();
    const items = calendarItems([a, c], [], [], [], et(16, 0), et(23, 0), NOW, TZ);
    expect(items.find(x => x.contactId === a.id)?.mins).toBe(60);
    expect(items.find(x => x.contactId === c.id)?.mins).toBe(10);
  });
  it('setting the default length on a booking with none stored leaves the record as it was', () => {
    expect(withBooking(appt(), 'appt', { mins: DEFAULT_MINS.appt }).callLen).toBeNull();
  });
});

describe('moving and resizing', () => {
  it('moves an appointment to another day, keeping its length, and asks for a new confirmation', () => {
    const a = appt({ callLen: { at: et(18, 14), mins: 45 }, confirmedAt: et(16, 8) });
    const r = moveBooking(a, 'appt', { at: et(19, 11) }, NOW, TZ, a.callAt);
    expect(r.refused).toBeUndefined();
    expect(r.contact.callAt).toBe(et(19, 11));
    expect(storedMins(r.contact)).toBe(45);
    expect(r.contact.confirmedAt).toBeNull();
    expect(r.contact.notes).toMatch(/Appointment moved to 11\/19, 11:00 AM/);
  });
  it('moves an appointment into the next week', () => {
    const a = appt();
    const r = moveBooking(a, 'appt', { at: et(25, 10) }, NOW, TZ, a.callAt);
    expect(r.contact.callAt).toBe(et(25, 10));
    expect(r.contact.callLen).toBeNull();          // still the default
  });
  it('resizes an appointment and keeps its confirmation', () => {
    const a = appt({ confirmedAt: et(16, 8) });
    const r = moveBooking(a, 'appt', { mins: 60 }, NOW, TZ, a.callAt);
    expect(r.contact.callAt).toBe(a.callAt);
    expect(eventMins(r.contact, 'appt')).toBe(60);
    expect(holdMins(r.contact)).toBe(60);
    expect(r.contact.confirmedAt).toBe(et(16, 8));
    expect(r.message).toMatch(/now 1 hr/);
  });
  it('moves and resizes a callback', () => {
    const c = cb();
    const moved = moveBooking(c, 'callback', { at: et(18, 16) }, NOW, TZ, c.callAt).contact;
    expect(moved.callAt).toBe(et(18, 16));
    expect(moved.notes).toMatch(/Callback moved/);
    const sized = moveBooking(moved, 'callback', { mins: 15 }, NOW, TZ, moved.callAt).contact;
    expect(eventMins(sized, 'callback')).toBe(15);
    expect(holdMins(sized)).toBe(15);
  });
  it('refuses lengths outside 5 minutes to 8 hours, and times already past', () => {
    const a = appt();
    expect(moveBooking(a, 'appt', { mins: 2 }, NOW, TZ).refused).toBeTruthy();
    expect(moveBooking(a, 'appt', { mins: 600 }, NOW, TZ).refused).toBeTruthy();
    expect(moveBooking(a, 'appt', { at: et(15, 10) }, NOW, TZ).refused).toMatch(/passed/);
  });
  it('refuses a booking that is no longer open', () => {
    const sold = contact({ tag: TAGS.sold, callAt: et(18, 14) });
    expect(moveBooking(sold, 'appt', { at: et(19, 10) }, NOW, TZ).refused).toBeTruthy();
    expect(moveBooking(appt(), 'callback', { at: et(19, 10) }, NOW, TZ).refused).toBeTruthy();
  });
  it('a change that makes no difference is ignored (no Undo step, no note)', () => {
    const a = appt();
    const r = moveBooking(a, 'appt', { at: a.callAt!, mins: 30 }, NOW, TZ, a.callAt);
    expect(r.ignored).toBe(true);
    expect(r.contact).toBe(a);
  });
  it('reminders turned off for the appointment stay off after a move', () => {
    const a = appt({ remOffAt: et(18, 14) });
    expect(moveBooking(a, 'appt', { at: et(19, 10) }, NOW, TZ).contact.remOffAt).toBe(et(19, 10));
  });
  it('adds no activity log events, so a move never counts as a new booking', () => {
    const r = moveBooking(appt(), 'appt', { at: et(19, 10) }, NOW, TZ);
    expect(r.events).toEqual([]);
    expect(realBookings([]).size).toBe(0);
  });
});

describe('undo and stale edits', () => {
  it('never changes the contact it was given, so Undo (which puts the saved copy back) restores time, length and reminders', () => {
    const a = appt({ callLen: { at: et(18, 14), mins: 45 }, remOffAt: et(18, 14), confirmedAt: et(16, 8) });
    const copy = structuredClone(a);
    const r = moveBooking(a, 'appt', { at: et(20, 10), mins: 60 }, NOW, TZ, a.callAt);
    expect(r.contact.callAt).toBe(et(20, 10));
    expect(a).toEqual(copy);                                // the undo snapshot is this untouched object
    expect(eventMins(a, 'appt')).toBe(45);
    expect(a.remOffAt).toBe(a.callAt);
  });
  it('refuses a drop made on a screen that still showed the old time (changed on another device or in Google)', () => {
    const a = appt({ callAt: et(18, 16) });                 // already moved elsewhere
    const r = moveBooking(a, 'appt', { at: et(19, 10) }, NOW, TZ, et(18, 14));
    expect(r.refused).toMatch(/changed somewhere else/);
    expect(r.contact).toBe(a);
  });
});

describe('time zones and daylight saving', () => {
  it('a length is real minutes, across the spring-forward night', () => {
    const before = zoned(2027, 3, 13, 10, 0, TZ);           // Sat 3/13/2027 10 AM EST
    const after = zoned(2027, 3, 15, 10, 0, TZ);            // Mon 3/15/2027 10 AM EDT
    expect(after - before).toBe(2 * 24 * 60 * MIN - 60 * MIN);
    const a = contact({ tag: TAGS.scheduled, callAt: before, callLen: { at: before, mins: 90 } });
    const r = moveBooking(a, 'appt', { at: after }, before - 86_400_000, TZ, before);
    expect(r.contact.notes).toMatch(/3\/15, 10:00 AM/);
    expect(eventFor(r.contact, 'appt', r.contact.callAt!, { mins: eventMins(r.contact, 'appt') }).end - after).toBe(90 * MIN);
  });
  it('an appointment that runs over the fall-back hour keeps its length', () => {
    const at = zoned(2026, 11, 1, 1, 0, TZ);                // 1 AM EDT, the night clocks go back
    const a = contact({ tag: TAGS.scheduled, callAt: at, callLen: { at, mins: 120 } });
    expect(eventFor(a, 'appt', at, { mins: eventMins(a, 'appt') }).end - at).toBe(120 * MIN);
  });
});

describe('reminders', () => {
  const rule: RemRule = { id: 'r1h', name: '1 hour before', on: true, when: { kind: 'before', mins: 60 }, for: 'all', texts: ['See you at {at}, {first}'] };
  const run = (cs: Contact[], now: number, state: RemState) => dueReminders({ contacts: cs, now, rules: [rule], state, agentName: 'Agent' });
  it('a resize keeps the same reminder keys (nothing re-sent); a move plans them for the new time', () => {
    const a = appt();
    const sized = moveBooking(a, 'appt', { mins: 60 }, NOW, TZ).contact;
    expect(remKey(sized, 'r1h')).toBe(remKey(a, 'r1h'));
    const moved = moveBooking(a, 'appt', { at: et(19, 14) }, NOW, TZ).contact;
    expect(remKey(moved, 'r1h')).not.toBe(remKey(a, 'r1h'));
  });
  it('sends once, and moving away and back never sends the same reminder again', () => {
    const a = appt();
    const state: RemState = { sent: {}, seen: {} };
    run([a], NOW, state);                                   // seen well before
    const first = run([a], a.callAt! - 60 * MIN, state);
    expect(first).toHaveLength(1);
    state.sent[first[0].key] = a.callAt! - 60 * MIN;
    expect(run([a], a.callAt! - 55 * MIN, state)).toHaveLength(0);
    const resized = moveBooking(a, 'appt', { mins: 60 }, NOW, TZ).contact;
    expect(run([resized], a.callAt! - 50 * MIN, state)).toHaveLength(0);
    // moved later, then back: the original time's reminder was already sent
    const later = moveBooking(a, 'appt', { at: et(18, 17) }, a.callAt! - 50 * MIN, TZ).contact;
    const back = moveBooking(later, 'appt', { at: a.callAt! }, a.callAt! - 45 * MIN, TZ).contact;
    expect(run([back], a.callAt! - 45 * MIN, state)).toHaveLength(0);
  });
});

describe('Google Calendar sync', () => {
  const row = (w: WantedEvent, over: Partial<Row> = {}): Row => ({ uid: w.uid, google_id: 'g-' + w.uid, contact_id: w.contactId, start_at: w.start, hash: hashOf(w), ...over });
  it('sends the stored length, and a length change is a new write', () => {
    const a = appt();
    const [w0] = wantedEvents([a], NOW);
    expect(w0.end - w0.start).toBe(30 * MIN);
    const sized = moveBooking(a, 'appt', { mins: 60 }, NOW, TZ).contact;
    const [w1] = wantedEvents([sized], NOW);
    expect(w1.end - w1.start).toBe(60 * MIN);
    const plan = planSync([w1], [row(w0)], new Map([['g-' + w0.uid, { start: w0.start, end: w0.end, cancelled: false }]]), NOW);
    expect(plan.upsert.map(x => x.uid)).toEqual([w1.uid]);
    expect(plan.moves).toEqual([]);
  });
  it('callbacks go to Google as 10 minutes unless a length was set', () => {
    const c = cb();
    expect(wantedEvents([c], NOW)[0].end - c.callAt!).toBe(10 * MIN);
    expect(wantedEvents([moveBooking(c, 'callback', { mins: 30 }, NOW, TZ).contact], NOW)[0].end - c.callAt!).toBe(30 * MIN);
  });
  it('a length changed in Google Calendar comes back to Dispatch', () => {
    const a = appt();
    const [w] = wantedEvents([a], NOW);
    const plan = planSync([w], [row(w)], new Map([['g-' + w.uid, { start: w.start, end: w.start + 45 * MIN, cancelled: false }]]), NOW);
    expect(plan.moves).toEqual([{ contactId: a.id, start: w.start, mins: 45, uid: w.uid, kind: 'appt' }]);
  });
  it('a move in Google Calendar keeps the length unless that changed too', () => {
    const a = appt();
    const [w] = wantedEvents([a], NOW);
    const plan = planSync([w], [row(w)], new Map([['g-' + w.uid, { start: w.start + 60 * MIN, end: w.start + 90 * MIN, cancelled: false }]]), NOW);
    expect(plan.moves).toEqual([{ contactId: a.id, start: w.start + 60 * MIN, uid: w.uid, kind: 'appt' }]);
  });
  it('Dispatch wins when both sides changed the length since the last sync', () => {
    const a = appt();
    const [w0] = wantedEvents([a], NOW);
    const [w1] = wantedEvents([moveBooking(a, 'appt', { mins: 60 }, NOW, TZ).contact], NOW);
    const plan = planSync([w1], [row(w0)], new Map([['g-' + w0.uid, { start: w0.start, end: w0.start + 45 * MIN, cancelled: false }]]), NOW);
    expect(plan.moves).toEqual([]);
    expect(plan.upsert).toHaveLength(1);
  });
  it('rows written before lengths existed, or adopted from the old sheet, change nothing on their own', () => {
    const a = appt();
    const [w] = wantedEvents([a], NOW);
    const g = new Map([['g-' + w.uid, { start: w.start, end: w.end, cancelled: false }]]);
    expect(planSync([w], [row(w)], g, NOW)).toMatchObject({ moves: [], upsert: [] });
    const adopted = planSync([w], [row(w, { hash: '' })], new Map([['g-' + w.uid, { start: w.start, end: w.start + 60 * MIN, cancelled: false }]]), NOW);
    expect(adopted.moves).toEqual([]);
    expect(sentEnd({ hash: '' })).toBeNull();
    expect(sentEnd({ hash: hashOf(w) })).toBe(w.end);
  });
  it('a failed write is tried again: the row keeps what was last sent, so the next sync still sees the change', () => {
    const a = appt();
    const [w0] = wantedEvents([a], NOW);
    const [w1] = wantedEvents([moveBooking(a, 'appt', { at: et(19, 10) }, NOW, TZ).contact], NOW);
    const g = new Map([['g-' + w0.uid, { start: w0.start, end: w0.end, cancelled: false }]]);
    const once = planSync([w1], [row(w0)], g, NOW);
    const again = planSync([w1], [row(w0)], g, NOW);          // the write failed: nothing was saved
    expect(once.upsert.map(x => x.start)).toEqual([et(19, 10)]);
    expect(again.upsert.map(x => x.start)).toEqual([et(19, 10)]);
    expect(again.moves).toEqual([]);                          // and Dispatch's new time isn't undone
  });
  it('one event per booking: the uid stays the same through moves and resizes', () => {
    const a = appt();
    const b = moveBooking(moveBooking(a, 'appt', { at: et(19, 10) }, NOW, TZ).contact, 'appt', { mins: 60 }, NOW, TZ).contact;
    expect(wantedEvents([b], NOW).map(x => x.uid)).toEqual(wantedEvents([a], NOW).map(x => x.uid));
  });
});
