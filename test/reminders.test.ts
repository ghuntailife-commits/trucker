import { describe, expect, it } from 'vitest';
import { contact, et, MIN } from './helpers';
import { TAGS } from '../src/rules/tags';
import { DEFAULT_REMINDERS, defaultSetup, georgeSet, dueReminders, dueAt, pickText, planFor, pruneState, rulesFor, type RemRule, type RemState } from '../src/reminders/plan';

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
  it('morning-of only for afternoon appointments, sent even when confirmed (George, 2026-12-19); existing bookings count on the first run', () => {
    const c = booked(appt), s = st();
    expect(run([c], et(20, 10, 5), s, ALL, true).map(x => x.kind)).toEqual(['confirmToday']);
    const ok = booked(appt, { confirmedAt: et(19, 20) }), s2 = st();
    expect(run([ok], et(20, 10, 5), s2, ALL, true).map(x => x.kind)).toEqual(['confirmToday']);
    const skip = defaultSetup(ALL).rules.map(r => ({ ...r, skipConfirmed: true }));   // an old "skip when confirmed" tick on the morning text
    expect(dueReminders({ contacts: [ok], now: et(20, 10, 5), rules: skip, state: st(), agentName: 'George', firstRun: true }).map(x => x.kind)).toEqual(['confirmToday']);
    const onlyNo = defaultSetup(ALL).rules.map(r => (r.id === 'hour' ? { ...r, ifConfirmed: 'no' as const } : r));   // 1 hour before set to "not confirmed" only
    expect(dueReminders({ contacts: [ok], now: et(20, 15, 2), rules: onlyNo, state: st(), agentName: 'George', firstRun: true }).map(x => x.kind)).toEqual(['hour']);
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

describe("each agent's own reminders", () => {
  const appt = et(20, 16);                       // 3 PM CT
  const rule = (over: Partial<RemRule>): RemRule => ({ id: 'r1', name: 'Two hours', on: true, when: { kind: 'before', mins: 120 }, for: 'all', texts: ['A {first}'], ...over });
  const go = (cs: ReturnType<typeof contact>[], now: number, rules: RemRule[], s = st()) =>
    dueReminders({ contacts: cs, now, rules, state: s, agentName: 'George', firstRun: true });
  it('their own timing and who gets it: truckers and Hardcards get their own text', () => {
    const rules = [rule({ id: 't', for: 'truckers', texts: ['Trucker {first}'] }), rule({ id: 'h', for: 'hardcards', texts: ['Union {first}'] })];
    const tr = booked(appt, { first: 'Ann' }), hc = booked(appt, { id: 'hc1', first: 'Bo', list: 'Hardcards' });
    expect(go([tr, hc], et(20, 14, 5), rules).map(x => x.body)).toEqual(['Trucker Ann', 'Union Bo']);
    expect(go([tr], et(20, 13, 50), rules)).toEqual([]);                 // not yet
  });
  it('variations: a contact keeps the same version, contacts get different ones', () => {
    const texts = ['one', 'two', 'three'];
    expect(pickText(texts, 'a|1|r')).toBe(pickText(texts, 'a|1|r'));
    expect(new Set(Array.from({ length: 30 }, (_, i) => pickText(texts, `c${i}|1|r`))).size).toBe(3);
  });
  it('same-day and day-before at their own times; off for one appointment; paused sends nothing', () => {
    const morning = rule({ id: 'm', when: { kind: 'sameDay', at: 10 * 60 + 30 } });
    expect(go([booked(appt)], et(20, 11, 35), [morning]).length).toBe(1);   // 10:35 CT
    expect(go([booked(appt, { remOffAt: appt })], et(20, 11, 35), [morning])).toEqual([]);
    expect(go([booked(appt, { remOffAt: appt - 1 })], et(20, 11, 35), [morning]).length).toBe(1);   // moved: back on
    expect(rulesFor({ reminders: { paused: true, rules: [morning] } })).toEqual([]);
    const night = rule({ id: 'n', when: { kind: 'dayBefore', at: 19 * 60 } });
    expect(go([booked(appt)], et(19, 20, 5), [night]).length).toBe(1);       // 7:05 PM CT the day before
  });
  it('defaults keep the old ids (nothing sent twice) and the plan shows what goes out when', () => {
    expect(defaultSetup().rules.map(r => [r.id, r.on])).toEqual([['booked', false], ['confirmTomorrow', true], ['confirmToday', false], ['hour', true]]);
    const p = planFor(booked(appt), rulesFor(null), 'George');
    expect(p.map(x => x.rule.id)).toEqual(['confirmTomorrow', 'hour']);
    expect(p[1].body).toContain('3:00 PM CT');
  });
  it('right after booking: only new bookings, once, and not for ones already there', () => {
    const conf = rule({ id: 'b', when: { kind: 'booked' }, texts: ['Booked {first}'] });
    const s = st();
    expect(go([booked(appt, { id: 'old' })], et(18, 12), [conf], s)).toEqual([]);         // first run: already booked
    const out = dueReminders({ contacts: [booked(appt, { id: 'old' }), booked(appt, { id: 'new', first: 'Cy' })], now: et(18, 12, 3), rules: [conf], state: s, agentName: 'George' });
    expect(out.map(x => x.body)).toEqual(['Booked Cy']);
    for (const x of out) s.sent[x.key] = 1;
    expect(dueReminders({ contacts: [booked(appt, { id: 'new' })], now: et(18, 12, 13), rules: [conf], state: s, agentName: 'George' })).toEqual([]);
  });
  it("George's set: day and short time, union by Hardcard, confirmed or not at 1 hour, no morning text after a same-day confirmation", () => {
    const rules = georgeSet().rules, s = st();
    const tr = booked(appt, { id: 't1', first: 'Ann' }), hc = booked(appt, { id: 'h1', first: 'Bo', list: 'Hardcards', company: 'Teamsters Local 89' });
    go([], et(18, 12), rules, s);
    const conf = dueReminders({ contacts: [tr, hc], now: et(20, 10), rules, state: s, agentName: 'George' });   // booked 9 AM CT the same day
    expect(conf[0].body).toMatch(/for Friday at 3pm CT to go over/);
    expect(conf[1].body).toContain('through Teamsters Local 89');
    for (const x of conf) s.sent[x.key] = et(20, 10);
    expect(dueReminders({ contacts: [tr], now: et(20, 10, 15), rules, state: s, agentName: 'George' })).toEqual([]);   // no AM after CONF
    const h = dueReminders({ contacts: [tr], now: et(20, 15, 2), rules, state: s, agentName: 'George' });
    expect(h[0].kind).toBe('g-1h-no');
    const ok = dueReminders({ contacts: [booked(appt, { id: 'c1', confirmedAt: et(19, 12) })], now: et(20, 15, 2), rules, state: { sent: {}, seen: {} }, agentName: 'George', firstRun: true });
    expect(ok[0].kind).toBe('g-1h-yes');
    expect(ok[0].body).toMatch(/at 3pm CT/);
  });
  it('a text sent by hand in the last 2 hours holds the next reminder unless they confirmed', () => {
    const rules = georgeSet().rules, c = booked(appt, { id: 'z1', phone: '(615) 555-0100' });
    const base = { contacts: [c], now: et(20, 15, 2), rules, agentName: 'George', firstRun: true };
    expect(dueReminders({ ...base, state: st(), lastOut: { '6155550100': et(20, 14) } })).toEqual([]);
    expect(dueReminders({ ...base, state: st(), lastOut: { '6155550100': et(20, 12) } }).length).toBe(1);
  });
  it("George's team starts from his texts", () => {
    expect(rulesFor(null, undefined, 'gracie')[0].id).toBe('g-conf');
    expect(rulesFor(null, undefined, 'braga')[0].id).toBe('booked');
  });
});
