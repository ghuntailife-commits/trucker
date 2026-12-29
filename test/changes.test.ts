// Results changed with View as (George, 2026-12-26). Made-up people only.
import { describe, expect, it } from 'vitest';
import { applyInbox, diffState, isEmpty } from '../src/app-store/inbox';
import { applyChanges, changeText, mergeNotes, resultChanges, type ResultChange, type Settled } from '../src/app-store/changes';
import { amendResult, holdTarget, type AmendForm, type AmendFrom, type AmendState, type AmendTo } from '../src/rules/amend';
import { sameRecord } from '../src/rules/records';
import { withNoProd, type NoSaleRecord, type SaleRecord } from '../src/rules/results';
import { TAGS, tagKind } from '../src/rules/tags';
import type { Contact, LogEvent } from '../src/rules/types';
import { contact } from './helpers';

const TZ = 'America/New_York', NOW = Date.UTC(2026, 11, 26, 20);
const c = (id: string, over: Partial<Contact> = {}) => contact({ id, first: 'Avery', last: id, tag: TAGS.sold, notes: '12/20: Sold', ...over });
const who = (id: string) => ({ first: 'Avery', last: id, phone: '', company: '', list: 'Truckers' });
const sale = (at: number, contactId: string, over: Partial<SaleRecord> = {}): SaleRecord =>
  ({ at, contactId, alpType: 'Trial', alp: 1200, monthly: 100, wholeLife: 25000, adb: 0, email: '', note: '', calledInto: false, who: who(contactId), ...over });
const tag = (at: number, contactId: string, t: string = TAGS.sold) => ({ at, contactId, kind: 'Tag', tag: t, list: '', first: 'Avery', last: contactId, phone: '', count: 1, dials: 1, reach: true }) as LogEvent;
type S = AmendState & { settled?: Settled[] };
const start = (): S => ({ contacts: [c('a'), c('b')], log: [tag(1000, 'a'), tag(2000, 'b')], sales: [sale(1000, 'a'), sale(2000, 'b')], noSales: [] });

/** Through the database and back: fields come back in another order, and undefined ones are gone. */
const stored = <T,>(x: T): T => JSON.parse(JSON.stringify(x), (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => p.localeCompare(q))) : v));
const send = (from: S, to: Partial<S>, also?: Set<string>): ResultChange[] => stored(resultChanges(from, { ...from, ...to }, also));
const got = (s: S, ch: ResultChange[]) => applyChanges(s, ch);
const why = (s: S) => (s.settled ?? []).map(x => x.why ?? 'added');
const results = (s: S) => ({ contacts: s.contacts, log: s.log, sales: s.sales, noSales: s.noSales });
const noSale = { objections: ['Price'], reason: 'x', followUp: '', followUpNote: '' };
const FORM: Record<string, AmendForm> = { sold: { sale: { ...sale(0, ''), alpType: 'Standard', alp: 1500 } }, presented: { noSale }, noshow: {} };
const amend = (s: S, from: AmendFrom, index: number, to: AmendTo, form = FORM[to], now = NOW): S => {
  const r = amendResult(s, holdTarget(s, { from, index }), to, form, now, TZ); if ('error' in r) throw new Error(r.error); return { ...s, ...r.state };
};
const noProd = (s: S, i: number, on = true): S => ({ ...s, sales: s.sales.map((x, n) => (n === i ? withNoProd(x, on, NOW) : x)) });

describe('a changed result reaches the agent whole', () => {
  it('an edited sale replaces the old one, and taking it in twice changes nothing', () => {
    const s = start(), ch = send(s, amend(s, 'sold', 0, 'sold')), out = got(s, ch);
    expect(out.sales.map(x => [x.contactId, x.alpType, x.alp])).toEqual([['a', 'Standard', 1500], ['b', 'Trial', 1200]]);
    expect(out.log).toHaveLength(2);
    expect(got(out, ch)).toBe(out);
    expect(results(got({ ...out, settled: undefined }, ch))).toEqual(results(out));   // even if this screen forgot it had
  });
  it('No prod, and counting it again', () => {
    const s = start(), off = noProd(s, 0), one = send(s, off), two = [...one, ...send(off, noProd(off, 0, false))];
    expect(got(s, one).sales[0]).toMatchObject({ alp: 0, noProd: { alp: 1200 } });
    expect(got(s, two).sales).toEqual(s.sales);
  });
  it('a sale added with an earlier date is the one that is sent, once, even when it is queued twice', () => {
    const s = start(), add = { sales: [s.sales[0], sale(1500, 'new'), s.sales[1]] };
    const out = got(s, [...send(s, add), ...send(s, add)]);
    expect(out.sales.map(x => x.contactId)).toEqual(['a', 'new', 'b']);
    expect(why(out)).toEqual(['added', 'added']);
    const twin = sale(1500, 'new');
    expect(got(s, send(s, { sales: [...s.sales, twin, { ...twin }] })).sales.filter(x => x.contactId === 'new')).toHaveLength(1);
  });
  it('a spouse’s policy added to an old sale, then edited on its own', () => {
    const s = start(), sp = sale(1000, 'a', { spouse: true, alp: 300 }), with1 = { ...s, sales: [s.sales[0], sp, s.sales[1]] };
    const out = got(s, [...send(s, with1), ...send(with1, { sales: [s.sales[0], { ...sp, alp: 400 }, s.sales[1]] })]);
    expect(out.sales.map(x => [x.contactId, !!x.spouse, x.alp])).toEqual([['a', false, 1200], ['a', true, 400], ['b', false, 1200]]);
  });
  it('taking a sale out and undoing it before the agent’s screen picks it up leaves it in', () => {
    const s = start(), gone = { ...s, sales: [s.sales[1]] };
    expect(got(s, send(s, gone)).sales.map(x => x.contactId)).toEqual(['b']);
    expect(got(s, [...send(s, gone), ...send(gone, { sales: s.sales })]).sales).toEqual(s.sales);
  });
  const kinds = ['sold', 'presented', 'noshow'] as const;
  const three = kinds.flatMap(x => kinds.flatMap(y => kinds.map(z => [x, y, z] as const)));
  it.each(three)('sold, then %s, %s and %s', (...steps) => {
    const s = start(), queue: ResultChange[] = [];
    let mine = s, from: AmendFrom = 'sold';
    steps.forEach((to, n) => {
      const index = from === 'sold' ? mine.sales.findIndex(x => x.contactId === 'a') : from === 'presented' ? 0 : mine.log.findIndex(e => e.contactId === 'a' && tagKind(e.tag) === 'noshow');
      const next = amend(mine, from, index, to, to === 'sold' ? { sale: { ...FORM.sold.sale!, alp: 1500 + n } } : FORM[to], NOW + n);
      queue.push(...send(mine, next, new Set(queue.map(x => x.contactId)))); mine = next; from = to;
    });
    const out = got(s, queue);
    expect(sameRecord(results(out), results(mine))).toBe(true);
    expect(why(out).every(x => x === 'added')).toBe(true);
    expect(got(out, queue)).toBe(out);
    expect(sameRecord(results(got(stored(out), queue)), results(mine))).toBe(true);
  });
});

describe('a change that no longer fits is refused whole', () => {
  const refused = (s: S, ch: ResultChange[], reason: string) => { const out = got(s, ch); expect(results(out)).toEqual(results(s)); expect(why(out)).toEqual(ch.map(() => reason)); };
  it('the ALP was edited here while the agent set No prod, and the other way round', () => {
    const s = start(), alp = amend(s, 'sold', 0, 'sold', { sale: { ...FORM.sold.sale!, alp: 1800 } }), off = noProd(s, 0);
    refused(off, send(s, alp), 'changed');
    refused(alp, send(s, off), 'changed');
  });
  it('the agent wrote on the sale, changed it to something else, or took it out', () => {
    const s = start(), ch = send(s, amend(s, 'sold', 0, 'presented'));
    refused({ ...s, sales: [{ ...s.sales[0], note: 'signed today' }, s.sales[1]] }, ch, 'changed');
    refused(amend(s, 'sold', 0, 'noshow'), ch, 'missing');
    refused({ ...s, sales: [s.sales[1]] }, ch, 'missing');
  });
  it('the agent added the spouse’s policy to a sale that became Presented: no policy is left on its own', () => {
    const s = start(), sp = sale(1000, 'a', { spouse: true, alp: 300 });
    refused({ ...s, sales: [s.sales[0], sp, s.sales[1]] }, send(s, amend(s, 'sold', 0, 'presented')), 'spouse');
    refused(amend(s, 'sold', 0, 'presented'), send(s, { sales: [s.sales[0], sp, s.sales[1]] }), 'spouse');
  });
  it('two of the agent’s sales match', () => {
    const s = start();
    refused({ ...s, sales: [s.sales[0], { ...s.sales[0] }, s.sales[1]] }, send(s, noProd(s, 0)), 'twice');
  });
  it('the contact has moved on, and nothing is half done', () => {
    const s = start(), ch = send(s, amend(s, 'sold', 0, 'presented'));
    refused({ ...s, contacts: [{ ...s.contacts[0], tag: TAGS.scheduled, callAt: 5 }, s.contacts[1]] }, ch, 'contact');
  });
  it('a later change that built on a refused one is refused too, and other people’s changes still land', () => {
    const s = start(), one = amend(s, 'sold', 0, 'presented'), two = amend(one, 'presented', 0, 'noshow'), three = noProd(two, 0);
    const out = got(noProd(s, 0), [...send(s, one), ...send(one, two), ...send(two, three)]);
    expect(why(out)).toEqual(['changed', 'missing', 'added']);
    expect(out.sales.map(x => !!x.noProd)).toEqual([true, true]);
    expect(out.noSales).toEqual([]);
  });
  it('one that was taken in is not refused later because the agent has edited it since', () => {
    const s = start(), ch = send(s, noProd(s, 0)), out = got(s, ch), since = { ...out, sales: [{ ...out.sales[0], note: 'mine' }, out.sales[1]] };
    expect(got(since, ch)).toBe(since);
  });
});

describe('what the agent did meanwhile is kept', () => {
  it('new notes, dials and other contacts', () => {
    const s = start(), ch = send(s, amend(s, 'sold', 0, 'sold'));
    const now = { ...s, contacts: [{ ...s.contacts[0], notes: `${s.contacts[0].notes} | 12/26: Called, very happy`, dials: 9 }, s.contacts[1]] };
    const a = got(now, ch).contacts[0];
    expect(a.dials).toBe(9);
    expect(a.notes).toContain('Called, very happy');
    expect(a.notes).toContain('Result edited');
    expect(a.notes.split(' | ')).toHaveLength(4);
  });
  it('notes: lines are added and taken back one by one', () => {
    expect(mergeNotes('a', 'a | b', 'a | mine')).toBe('a | mine | b');
    expect(mergeNotes('a | b', 'a', 'a | b | mine')).toBe('a | mine');
    expect(mergeNotes('a', 'a | b', 'a | b')).toBe('a | b');
    expect(mergeNotes('', 'b', 'mine')).toBe('mine | b');
  });
});

describe('screens on older code', () => {
  it('find nothing of a changed result in the inbox they know', () => {
    const s = start(), after = amend(s, 'sold', 0, 'presented'), ch = resultChanges(s, after), box = diffState(s, after, new Set(ch.map(x => x.contactId)));
    expect(ch).toHaveLength(1);
    expect(isEmpty(box)).toBe(true);
  });
  it('still get a new contact and plain history the way they always have', () => {
    const s = start(), n = c('n', { tag: '' }), after = { ...s, contacts: [...s.contacts, n], log: [...s.log, { ...tag(3000, 'b'), kind: 'Import' } as unknown as LogEvent] };
    expect(resultChanges(s, after)).toEqual([]);
    const out = applyInbox({ ...s, savedOrder: [] as string[] }, diffState(s, after));
    expect(out.contacts.map(x => x.id)).toEqual(['a', 'b', 'n']);
    expect(out.log).toHaveLength(3);
  });
  it('someone with a change on its way has the rest follow it, in order', () => {
    const s = start(), one = amend(s, 'sold', 0, 'presented'), two = { ...one, contacts: one.contacts.map(x => (x.id === 'a' ? { ...x, tag: TAGS.scheduled, callAt: 77 } : x)) };
    expect(resultChanges(one, two)).toEqual([]);
    const out = got(s, [...send(s, one), ...send(one, two, new Set(['a']))]);
    expect(out.contacts[0]).toMatchObject({ tag: TAGS.scheduled, callAt: 77 });
    expect(out.noSales).toHaveLength(1);
  });
});

it('says what a change was, so it can be made again', () => {
  const s = start();
  expect(changeText(resultChanges(s, amend(s, 'sold', 0, 'sold'))[0])).toBe('Sale of $1,200 Trial changed to $1,500 Standard');
  expect(changeText(resultChanges(s, amend(s, 'sold', 0, 'presented'))[0])).toBe('Sale of $1,200 Trial changed to Presented, no sale');
  expect(changeText(resultChanges(s, noProd(s, 0))[0])).toBe('Sale of $1,200 Trial changed to $1,200 Trial, No prod');
  const p: S = { ...s, noSales: [{ ...noSale, at: 1, contactId: 'z', calledInto: false } as NoSaleRecord] };
  expect(changeText(resultChanges(p, { ...p, noSales: [{ ...p.noSales[0], reason: 'y' }] })[0])).toBe('No-sale details changed');
});
