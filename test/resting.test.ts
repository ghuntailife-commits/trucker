// Resting contacts go back to the library (George, 2026-12-04). Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { contact, et } from './helpers';
import { isAged, isResting, restWhy, toRest, SETTLE_MS } from '../src/library/resting';
import { mergeReturns, planHandout, stateCounts, type LibraryContact } from '../src/library/library';
import { TAGS } from '../src/rules/tags';
import { DAY_MS } from '../src/rules/time';

const NOW = et(4, 20);
const lib = (over: Partial<LibraryContact>): LibraryContact => ({ id: 'L' + Math.random().toString(36).slice(2, 8), first: 'Avery', last: 'Test', phone: '(214) 555-0150',
  job: 'Driver', company: 'Acme Freight', city: 'Dallas', state: 'TX', linkedin: '', backup: '', notes: '', givenTo: '', givenAt: null, ...over });

describe('which contacts go back to rest', () => {
  it('worn out (14+ dials, nobody reached) and the agent’s own rest', () => {
    expect(restWhy(contact({ dials: 14, lastDialed: NOW - DAY_MS }), NOW)).toBe('worn');
    expect(restWhy(contact({ dials: 13, lastDialed: NOW - DAY_MS }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 3, holdKind: 'rest', holdUntil: NOW + 75 * DAY_MS }), NOW)).toBe('rested');
  });
  it('leaves callbacks, sales, paused, Hardcards, no-number and just-dialed contacts alone', () => {
    expect(restWhy(contact({ dials: 15, tag: TAGS.callback }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 15, tag: TAGS.sold }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 15, holdKind: 'pause', holdUntil: 8.64e15 }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 15, list: 'Hardcards' }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 15, phone: '', backup: '' }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 15, lastDialed: NOW - SETTLE_MS + 60_000 }), NOW)).toBeNull();
  });
  it('rests until the agent’s date, or 75 days for worn ones', () => {
    const r = toRest([contact({ id: 'a', dials: 14 }), contact({ id: 'b', holdKind: 'rest', holdUntil: NOW + 10 * DAY_MS })], NOW);
    expect(r.map(x => [x.c.id, x.why, (x.until - NOW) / DAY_MS])).toEqual([['a', 'worn', 75], ['b', 'rested', 10]]);
  });
});

describe('the library Resting tab', () => {
  it('a returned contact rests, isn’t counted open and can’t be sent until its date', () => {
    const c = contact({ first: 'Casey', last: 'Rest', phone: '(214) 555-0190', state: 'TX', dials: 15 });
    const st = mergeReturns({ v: 1, contacts: [], handouts: [] }, [{ contact: c, byName: 'Sam', at: NOW, reason: 'Worn out', restUntil: NOW + 75 * DAY_MS }], i => 'r' + i).state;
    const l = st.contacts[0];
    expect(isResting(l, NOW)).toBe(true);
    expect(l.history).toMatchObject({ dials: 15, returnedBy: 'Sam' });
    expect(stateCounts(st.contacts, NOW)[0].open).toBe(0);
    expect(planHandout([l.id], st.contacts, { id: 'sam', name: 'Sam', states: ['Texas'] }, [], { now: NOW, nextId: i => 'n' + i })[0].result).toMatch(/resting until/);
    // sent straight from the Resting tab (George, 2026-12-18)
    expect(planHandout([l.id], st.contacts, { id: 'sam', name: 'Sam', states: ['Texas'] }, [], { now: NOW, nextId: i => 'n' + i, resting: true })[0].result).not.toMatch(/resting until/);
    expect(isResting(l, NOW + 76 * DAY_MS)).toBe(false);
    // after its date it's ready, but it stays in Aged with its return date (George, 2026-12-21)
    expect(isAged(l, NOW + 76 * DAY_MS)).toBe(true);
    expect(stateCounts(st.contacts, NOW + 76 * DAY_MS)[0].open).toBe(0);
  });
  it('an agent’s plain removal is open right away', () => {
    const st = mergeReturns({ v: 1, contacts: [lib({ id: 'x', phone: '(214) 555-0191', givenTo: 'Sam', restUntil: NOW + DAY_MS })], handouts: [] },
      [{ contact: contact({ phone: '(214) 555-0191' }), byName: 'Sam', at: NOW, reason: 'Wrong state' }], i => 'r' + i).state;
    expect(isResting(st.contacts[0], NOW)).toBe(false);
    expect(isAged(st.contacts[0], NOW)).toBe(true);
  });
});

describe('untouched contacts (George, 2026-12-04)', () => {
  const old = NOW - 15 * DAY_MS;
  it('over 8 dials, not dialed in 14 days, nothing open: goes to rest', () => {
    expect(restWhy(contact({ dials: 9, lastDialed: old }), NOW)).toBe('idle');
    expect(restWhy(contact({ dials: 10, lastDialed: old, tag: TAGS.notInterested }), NOW)).toBe('idle');
  });
  it('stays when dialed lately, 8 dials or fewer, or something is open', () => {
    expect(restWhy(contact({ dials: 9, lastDialed: NOW - 5 * DAY_MS }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 8, lastDialed: old }), NOW)).toBeNull();
    for (const tag of [TAGS.sold, TAGS.callback, TAGS.scheduled, TAGS.presented, TAGS.calledInto, TAGS.bad])
      expect(restWhy(contact({ dials: 12, lastDialed: old, tag }), NOW)).toBeNull();
    expect(restWhy(contact({ dials: 9, lastDialed: old, addedAt: NOW - DAY_MS }), NOW)).toBeNull();
  });
});

describe('no-shows (George, 2026-12-04)', () => {
  it('go back after 5 tries, or 14 days without contact; follow-ups and sales stay', () => {
    expect(restWhy(contact({ tag: TAGS.noshow, noShowTries: 5, lastDialed: NOW - DAY_MS }), NOW)).toBe('noshow');
    expect(restWhy(contact({ tag: TAGS.noshow, noShowTries: 2, lastDialed: NOW - 15 * DAY_MS, callAt: NOW - 16 * DAY_MS }), NOW)).toBe('noshow');
    expect(restWhy(contact({ tag: TAGS.noshow, noShowTries: 2, lastDialed: NOW - 3 * DAY_MS }), NOW)).toBeNull();
    expect(restWhy(contact({ tag: TAGS.presented, dials: 20, lastDialed: NOW - 60 * DAY_MS }), NOW)).toBeNull();
  });
});

// George 2026-12-21: Not interested leaves, Hung up stays, Do not call goes back for a DNC check. Made-up contacts only.
describe('Not interested, Hung up and Do not call', () => {
  const late = NOW - SETTLE_MS - 60_000;
  it('Not interested leaves after the Undo window; Hung up stays', () => {
    expect(restWhy(contact({ tag: TAGS.saidNo, dials: 1, lastDialed: late }), NOW)).toBe('notint');
    expect(restWhy(contact({ tag: TAGS.saidNo, dials: 1, lastDialed: NOW - 60_000 }), NOW)).toBeNull();
    expect(restWhy(contact({ tag: TAGS.notInterested, dials: 1, lastDialed: late }), NOW)).toBeNull();
  });
  it('Do not call leaves; hardcards never do', () => {
    expect(restWhy(contact({ tag: TAGS.dnc, dials: 1, lastDialed: late }), NOW)).toBe('dnc');
    expect(restWhy(contact({ tag: TAGS.dnc, dials: 1, lastDialed: late, list: 'Hardcards' }), NOW)).toBeNull();
    expect(restWhy(contact({ tag: TAGS.saidNo, dials: 1, lastDialed: late, list: 'Hardcards' }), NOW)).toBeNull();
  });
  it('a DNC contact waits for the check before anyone gets it', () => {
    const c = contact({ first: 'Drew', last: 'Check', phone: '(214) 555-0193', state: 'TX', dials: 2, tag: TAGS.dnc });
    const st = mergeReturns({ v: 1, contacts: [], handouts: [] }, [{ contact: c, byName: 'Sam', at: NOW, reason: 'Do not call', restUntil: NOW + 75 * DAY_MS }], i => 'd' + i).state;
    const to = { id: 'sam', name: 'Sam', states: ['Texas'] };
    expect(st.contacts[0].dncCheck).toBe(true);
    expect(planHandout([st.contacts[0].id], st.contacts, to, [], { now: NOW, nextId: i => 'n' + i, resting: true })[0].result).toMatch(/DNC check/);
    const cleared = [{ ...st.contacts[0], dncCheck: false }];
    expect(planHandout([cleared[0].id], cleared, to, [], { now: NOW, nextId: i => 'n' + i, resting: true })[0].ok).toBe(true);
  });
});
