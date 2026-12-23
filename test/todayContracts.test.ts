// Today backend contracts (src/today/contracts.ts + TodayRow.reason). Made-up contacts only.
import { describe, it, expect } from 'vitest';
import { buildToday } from '../src/rules/today';
import { TAGS } from '../src/rules/tags';
import { V27_CONFIG as V27 } from '../src/rules/config';
import { explainRow, lineMode, contactHistory, comingUp, dayProgress, localContext } from '../src/today/contracts';
import { contact, et, MIN } from './helpers';

const now = et(10, 11);
const ctx = { now, snap: et(10, 8), savedOrder: [] as string[] };

describe('TodayRow.reason', () => {
  it('says which rule brought each row on, without changing the order', () => {
    const fresh = contact({ first: 'Fresh' });
    const retry = contact({ first: 'Retry', dials: 2, lastDialed: et(8, 9) });
    const newNum = contact({ first: 'NewNum', dials: 3, lastDialed: et(8, 9), newNumberMark: 3 });
    const cb = contact({ first: 'Callback', tag: TAGS.callback, dials: 1, lastDialed: et(9, 9), callAt: et(10, 10), status: 'Good' });
    const rows = buildToday([fresh, retry, newNum, cb], ctx, V27);
    expect(rows.map(r => r.contact.first).slice(0, 2)).toEqual(['Callback', 'NewNum']);
    const by = Object.fromEntries(rows.map(r => [r.contact.first, r.reason!]));
    expect(by.Callback.source).toBe('callbackDue');
    expect(by.Callback.callbackDue).toBe(true);
    expect(by.NewNum.source).toBe('newNumber');
    expect(by.Fresh.source).toBe('fresh');
    expect(by.Fresh.category).toBe(3);
    expect(by.Retry.source).toBe('due');
    expect(by.Retry.category).toBe(2);
  });
  it('records the saved-order position and the companies-first match', () => {
    const a = contact({ first: 'A', dials: 2, lastDialed: et(8, 9), company: 'UPS' });
    const b = contact({ first: 'B', dials: 2, lastDialed: et(8, 9) });
    const rows = buildToday([a, b], { ...ctx, savedOrder: [b.id, a.id] }, { ...V27, focusCompanies: ['ups'] });
    const ra = rows.find(r => r.contact.id === a.id)!.reason!;
    expect(ra.source).toBe('savedOrder');
    expect(ra.savedAt).toBe(1);
    expect(ra.focusCompany).toBe(true);
    expect(rows.map(r => r.contact.first)).toEqual(['B', 'A']);   // saved order still wins
  });
});

describe('explainRow', () => {
  it('explains a due callback and a hand-added row', () => {
    const cb = contact({ tag: TAGS.callback, dials: 1, lastDialed: et(9, 9), callAt: et(10, 10), status: 'Good' });
    const row = buildToday([cb], ctx, V27)[0];
    const e = explainRow(row);
    expect(e.source).toBe('callbackDue');
    expect(e.details[0]).toMatch(/goes to the top/);
    expect(explainRow({ contact: cb, why: 'Added by you', done: false }).source).toBe('added');
    expect(explainRow({ contact: cb, why: 'No-show · added by you', done: false })).toMatchObject({ source: 'added', headline: 'No-show · added to Today by you' });
  });
  it('done rows say so', () => {
    expect(explainRow({ contact: contact(), why: 'DONE TODAY - No answer', done: true }).headline).toBe('Done today · No answer');
  });
});

describe('lineMode', () => {
  const cb = contact({ tag: TAGS.callback, callAt: now - 5 * MIN });
  const plain = contact();
  it('a callback that came due cuts in, unless it was due before the agent picked a row', () => {
    expect(lineMode({ first: { contact: cb }, now, anchorActive: false, anchorAt: 0, sortedOrFiltered: false })).toBe('callbackCutIn');
    expect(lineMode({ first: { contact: cb }, now, anchorActive: true, anchorAt: now - MIN, sortedOrFiltered: false })).toBe('startHere');
  });
  it('otherwise start-here, screen order or rules order', () => {
    expect(lineMode({ first: { contact: plain }, now, anchorActive: false, anchorAt: 0, sortedOrFiltered: true })).toBe('screenOrder');
    expect(lineMode({ first: { contact: plain }, now, anchorActive: false, anchorAt: 0, sortedOrFiltered: false })).toBe('rules');
  });
});

describe('contactHistory', () => {
  it('merges dials, results and talk time, newest first', () => {
    const c = contact();
    const base = { contactId: c.id, list: c.list, first: c.first, last: c.last, phone: c.phone, count: 1, tag: '', dials: 1 };
    const log = [
      { ...base, at: et(9, 9), kind: 'Dial' as const },
      { ...base, at: et(9, 9, 1), kind: 'Tag' as const, tag: TAGS.callback, reach: true },
      { ...base, contactId: 'other', at: et(9, 10), kind: 'Dial' as const },
    ];
    const h = contactHistory(c.id, log, [{ at: et(9, 9, 2), contactId: c.id, seconds: 95 }]);
    expect(h.map(x => x.kind)).toEqual(['talk', 'result', 'dial']);
    expect(h[1].reached).toBe(true);
    expect(h[0].seconds).toBe(95);
  });
});

describe('comingUp', () => {
  it('lists timed callbacks and appointments in the window, skipping handled and held ones', () => {
    const cb = contact({ first: 'Cb', tag: TAGS.callback, callAt: now + 30 * MIN });
    const appt = contact({ first: 'Appt', tag: TAGS.scheduled, callAt: now + 60 * MIN, confirmedAt: now - 60 * MIN });
    const handled = contact({ tag: TAGS.callback, callAt: now - 10 * MIN, lastDialed: now - 5 * MIN });
    const far = contact({ tag: TAGS.scheduled, callAt: now + 600 * MIN });
    const held = contact({ tag: TAGS.callback, callAt: now + 10 * MIN, holdUntil: now + 86_400_000 });
    const out = comingUp([appt, cb, handled, far, held], now);
    expect(out.map(x => x.name.split(' ')[0])).toEqual(['Cb', 'Appt']);
    expect(out[0].mins).toBe(10);
    expect(out[1]).toMatchObject({ kind: 'appt', mins: 30, confirmed: true, overdue: false });
  });
});

describe('dayProgress and localContext', () => {
  it('uses the Home defaults when goals are not set', () => {
    const p = dayProgress({ calls: 4, avgTalk: 60, left: 10, total: 30, done: 20, dials: 50, connects: 5, scheduled: 1, presented: 0, sold: 0 }, {}, 0);
    expect(p.dials).toEqual({ done: 50, goal: 100, pct: 0.5 });
    expect(p.booked.goal).toBe(3);
    expect(p.connectRate).toBe(0.1);
    expect(dayProgress({ calls: 0, avgTalk: 0, left: 0, total: 0, done: 0, dials: 5, connects: 1, scheduled: 0, presented: 0, sold: 0 }, { dialGoal: 0 }, 0).connectRate).toBeNull();
  });
  it('knows when a contact can be called in their own zone', () => {
    const c = contact({ zone: 'PT', state: 'CA' });
    const early = localContext(c, et(10, 9), [8, 21]);   // 6 AM Pacific
    expect(early.callableNow).toBe(false);
    expect(early.opensInHours).toBe(2);
    expect(localContext(c, et(10, 14), [8, 21]).callableNow).toBe(true);
  });
});
