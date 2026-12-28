import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { amendResult, type AmendForm, type AmendState } from '../src/rules/amend';
import { asWritten, ratedText, spouseRecord, wasRated, withDeclined, withNoProd, type SaleRecord } from '../src/rules/results';
import { salesSummary } from '../src/reports/results';
import { addToFeed, newItems, seenOf, type Snap } from '../src/team/feed';
import { applyChanges, changeText, resultChanges, type Settled } from '../src/app-store/changes';
import { calendarItems } from '../src/calendar/events';
import { closesFrom, offWhy, saleFacts, submitted } from '../src/productionPilot/sales';
import { emptyDoc } from '../src/productionPilot/doc';
import { TAGS } from '../src/rules/tags';

const c = contact({ tag: TAGS.sold });
const trial: SaleRecord = { at: et(14, 12), contactId: c.id, alpType: 'Trial', alp: 1200, monthly: 100, wholeLife: 25_000, adb: 0, email: '', note: '', calledInto: false };
const st = (...sales: SaleRecord[]): AmendState => ({ contacts: [c], log: [], noSales: [], sales });
const form = (x: Partial<SaleRecord>, more: AmendForm = {}): AmendForm => {
  const { alpType, alp, monthly, wholeLife, adb } = { ...trial, ...x };
  return { sale: { alpType, alp, monthly, wholeLife, adb, email: '', note: '' }, ...more };
};
const edit = (s: AmendState, f: AmendForm, index = 0) => {
  const r = amendResult(s, { from: 'sold', index }, 'sold', f, et(20, 9), TZ);
  if ('error' in r) throw new Error(r.error);
  return r.state;
};
const notes = (s: AmendState) => s.contacts[0].notes;

describe('rated in underwriting', () => {
  const std = { alpType: 'Standard', alp: 1560, monthly: 130, wholeLife: 20_000 } as const;
  it('is a trial that turned standard with a different premium or coverage', () => {
    expect(wasRated(trial, { ...trial, ...std })).toBe(true);
    expect(wasRated(trial, { ...trial, alpType: 'Standard', wholeLife: 20_000 })).toBe(true);
    expect(wasRated(trial, { ...trial, alpType: 'Standard' })).toBe(false);   // approved as applied for
    expect(wasRated(trial, { ...trial, monthly: 130 })).toBe(false);          // still a trial
    expect(ratedText(trial, { ...trial, ...std })).toBe('$100.00 to $130.00 a month, $25,000 to $20,000 whole life');
  });
  it('keeps what was applied for, counts the new ALP and says so on the contact', () => {
    const s = edit(st(trial), form(std, { rated: true }));
    expect(s.sales[0]).toMatchObject({ alp: 1560, alpType: 'Standard', rated: { at: et(20, 9), from: { alp: 1200, monthly: 100, wholeLife: 25_000, adb: 0 } } });
    expect(notes(s)).toContain('rated: $100.00 to $130.00 a month');
    // a later edit that isn't a rating keeps the record of it
    expect(edit(s, form({ ...std, adb: 5000 })).sales[0].rated).toEqual(s.sales[0].rated);
  });
  it('is not recorded for a typo fix', () => {
    expect(edit(st(trial), form(std, { rated: false })).sales[0].rated).toBeUndefined();
  });
});

describe('declined', () => {
  it('takes ALP and monthly out, keeps the sale, and gives them back', () => {
    const d = withDeclined(trial, true, et(18, 9));
    expect(d).toMatchObject({ alp: 0, monthly: 0, alpType: 'Trial', declined: { at: et(18, 9), alp: 1200, monthly: 100 } });
    expect(withDeclined(d, true, et(19, 9))).toBe(d);
    expect(withDeclined(d, false, et(19, 9))).toEqual(trial);
  });
  it('keeps the real ALP of a No prod sale', () => {
    const d = withDeclined(withNoProd(trial, true, et(16, 9)), true, et(18, 9));
    expect(d.noProd).toBeUndefined();
    expect(asWritten(d)).toEqual(trial);
  });
  it('from the form: in the list, out of every total, with a note', () => {
    const s = edit(st(trial), form({}, { declined: true }));
    expect(s.sales).toHaveLength(1);
    expect(notes(s)).toContain('Declined in underwriting');
    const sum = salesSummary(s.sales, [], et(20, 10), TZ, 10_000);
    expect([sum.alp, sum.monthly, sum.trial.alp, sum.standard.alp, sum.today.alp, sum.biggest]).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('stays declined when edited, and can be taken back in the form', () => {
    const d = st(withDeclined(trial, true, et(18, 9)));
    expect(edit(d, form({ monthly: 110, alp: 1320 })).sales[0]).toMatchObject({ alp: 0, declined: { at: et(18, 9), alp: 1320, monthly: 110 } });
    const back = edit(d, form({ alpType: 'Standard' }, { declined: false })).sales[0];
    expect(back).toMatchObject({ alp: 1200, monthly: 100, alpType: 'Standard' });
    expect(back.declined).toBeUndefined();
  });
  it('declines one policy and leaves the spouse’s alone', () => {
    const sp = spouseRecord(trial, { first: 'Sam', last: 'Sample', sale: { alpType: 'Trial', alp: 600, monthly: 50, wholeLife: 0, adb: 0, email: '', note: '' } });
    const s = edit(st(trial, sp), form({}, { declined: true }));
    expect(s.sales.find(x => x.spouse)).toEqual(sp);
    expect(s.sales.find(x => !x.spouse)!.alp).toBe(0);
  });
  it('shows as declined on the calendar, with no ALP', () => {
    const items = calendarItems([c], [withDeclined(trial, true, et(18, 9))], [], [], et(1, 0), et(28, 0), et(20, 9), TZ);
    expect(JSON.stringify(items)).toContain('Declined');
    expect(JSON.stringify(items)).not.toContain('ALP $');
  });
  it('reaches the agent whole through View as, and is refused if the agent changed the sale first', () => {
    const base = { contacts: [c], log: [], sales: [trial], noSales: [] };
    const after = { ...base, sales: [withDeclined(trial, true, et(18, 9))] };
    const sent = resultChanges(base, after);
    expect(changeText(sent[0])).toBe('Sale of $1,200 Trial changed to $1,200 Trial, declined');
    expect(applyChanges(base, sent).sales).toEqual(after.sales);
    const theirs = { ...base, sales: [{ ...trial, alp: 1800, monthly: 150 }] };
    const got = applyChanges<typeof theirs & { settled?: Settled[] }>(theirs, sent);
    expect(got.sales).toEqual(theirs.sales);
    expect(got.settled?.[0]).toMatchObject({ id: sent[0].id, why: 'changed' });
  });
});

describe('the team’s Live sales card', () => {
  const me = { id: 'austin', name: 'Austin' };
  const snap = (...sales: SaleRecord[]): Snap => ({ contacts: [c], log: [], sales, noSales: [] });
  it('drops the ALP from the post already there, and never posts a declined sale again', () => {
    const posted = newItems(seenOf(snap()), snap(trial), me, 1000);
    const d = snap(withDeclined(trial, true, 2000));
    const fix = newItems(seenOf(snap(trial)), d, me, 2000);
    const feed = addToFeed(posted, fix);
    expect(feed).toEqual([{ ...posted[0], alp: 0 }]);
    expect(addToFeed(feed, fix)).toBe(feed);
    expect(addToFeed([], fix)).toEqual([]);                       // an old sale with no post stays quiet
    expect(newItems(seenOf(d), d, me, 3000)).toEqual([]);
    expect(addToFeed(feed, newItems(seenOf(d), snap(trial), me, 3000))[0].alp).toBe(1200);
  });
});

describe('the Production page', () => {
  it('keeps what a declined sale was sold for, counts none of it, and says why', () => {
    const later = { ...trial, at: et(15, 12), contactId: 'c2', alp: 600, monthly: 50 };
    const { facts, unreadable } = saleFacts([withDeclined(trial, true, et(18, 9)), withNoProd(later, true, et(18, 9)), { ...trial, at: et(16, 12), contactId: 'c3', alp: 900 }]);
    expect(unreadable).toBe(0);
    expect(facts.map(f => [f.original, f.countable, offWhy(f)])).toEqual([[120_000, 0, 'Declined'], [60_000, 0, 'No prod'], [90_000, 90_000, '']]);
    const closes = closesFrom(facts, emptyDoc(), TZ);
    expect(submitted(closes, closes[0].month, TZ)).toMatchObject({ closes: 3, original: 270_000, countable: 90_000, noProd: 1, declined: 1 });
  });
});
