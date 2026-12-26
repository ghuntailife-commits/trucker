// A form left open while the list moves must change the record it was opened on, or nothing (George, 2026-12-26). Made-up people only.
import { describe, expect, it } from 'vitest';
import { contact, et, TZ } from './helpers';
import { amendResult, findHeld, holdTarget, type AmendForm, type AmendState, type AmendTarget, type AmendTo } from '../src/rules/amend';
import { outsideSale, withNoProd, type NoSaleRecord, type SaleRecord } from '../src/rules/results';
import { TAGS } from '../src/rules/tags';
import type { LogEvent } from '../src/rules/types';

const now = et(26, 16);
const sale = (contactId: string, day: number, over: Partial<SaleRecord> = {}): SaleRecord => ({ at: et(day, 12), contactId, alpType: 'Standard', alp: 1200, monthly: 100, wholeLife: 25000, adb: 0, email: '', note: '', calledInto: false, ...over });
const noSale = (contactId: string, day: number): NoSaleRecord => ({ at: et(day, 12), contactId, calledInto: false, objections: ['Price'], reason: 'x', followUp: '', followUpNote: '' });
const tag = (id: string, day: number, t: string): LogEvent => ({ at: et(day, 12), contactId: id, list: 'Texas', first: 'A', last: 'B', phone: '', kind: 'Tag', count: 1, tag: t, dials: 2, reach: false });
const people = ['a', 'b', 'c'].map(id => contact({ id, tag: '' }));
const state = (over: Partial<AmendState>): AmendState => ({ contacts: people, log: [], sales: [], noSales: [], ...over });
const form: AmendForm = { sale: { alpType: 'Standard', alp: 1800, monthly: 150, wholeLife: 25000, adb: 0, email: '', note: '' } };
const run = (s: AmendState, t: AmendTarget, to: AmendTo, f = form) => amendResult(s, t, to, f, now, TZ);
const ok = (r: ReturnType<typeof run>) => { if ('error' in r) throw new Error(r.error); return r.state; };

describe('the list moves while the form is open', () => {
  const open = state({ sales: [sale('a', 10), sale('b', 12)] }), b = holdTarget(open, { from: 'sold', index: 1 });
  const moved = state({ sales: [sale('c', 5), sale('a', 10), sale('b', 12)] });
  it('changes B, not the sale now in B’s old place', () => {
    expect(ok(run(moved, b, 'sold')).sales.map(x => [x.contactId, x.alp])).toEqual([['c', 1200], ['a', 1200], ['b', 1800]]);
    expect(ok(run(moved, b, 'noshow', {})).sales.map(x => x.contactId)).toEqual(['c', 'a']);       // a one-tap change
    expect(ok(run(moved, b, 'presented', { noSale: noSale('b', 12) })).sales.map(x => x.contactId)).toEqual(['c', 'a']);
  });
  it('does the same for a no-sale and a no-show', () => {
    const p = holdTarget(state({ noSales: [noSale('a', 10), noSale('b', 12)] }), { from: 'presented', index: 1 });
    const out = ok(run(state({ noSales: [noSale('c', 5), noSale('a', 10), noSale('b', 12)] }), p, 'sold'));
    expect([out.noSales.map(x => x.contactId), out.sales.map(x => x.contactId)]).toEqual([['c', 'a'], ['b']]);
    const n = holdTarget(state({ log: [tag('a', 10, TAGS.noshow), tag('b', 12, TAGS.noshow)] }), { from: 'noshow', index: 1 });
    const log = ok(run(state({ log: [tag('c', 5, TAGS.noshow), tag('a', 10, TAGS.noshow), tag('b', 12, TAGS.noshow)] }), n, 'sold')).log;
    expect(log.map(e => [e.contactId, e.tag])).toEqual([['c', TAGS.noshow], ['a', TAGS.noshow], ['b', TAGS.sold]]);
  });
  it('refuses when the record changed, is gone, or is there twice', () => {
    const err = (s: AmendState) => { const r = run(s, b, 'sold'); return 'error' in r ? r.error : 'saved'; };
    expect(err(state({ sales: [sale('a', 10), sale('b', 12, { note: 'new' })] }))).toMatch(/changed after you opened it/);
    expect(err(state({ sales: [sale('a', 10), withNoProd(sale('b', 12), true, now)] }))).toMatch(/changed after you opened it/);
    expect(err(state({ sales: [sale('a', 10)] }))).toMatch(/no longer there/);
    expect(err(state({ sales: [sale('b', 12), sale('b', 12)] }))).toMatch(/two copies/);
  });
  it('tells a spouse’s policy from the sale it goes with, and notices when one was added', () => {
    const sp = sale('b', 12, { spouse: true, alp: 300 }), both = state({ sales: [sale('b', 12), sp] });
    const out = ok(run(state({ sales: [sale('a', 10), sale('b', 12), sp] }), holdTarget(both, { from: 'sold', index: 1 }), 'sold'));
    expect(out.sales.map(x => [x.contactId, !!x.spouse, x.alp])).toEqual([['a', false, 1200], ['b', false, 1200], ['b', true, 1800]]);
    expect(run(both, b, 'presented', { noSale: noSale('b', 12) })).toEqual({ error: expect.stringMatching(/spouse.s policy/) });
    expect(run(both, { from: 'sold', index: 0 }, 'sold', { ...form, spouse: { first: 'Sam', last: '', sale: form.sale! } })).toEqual({ error: expect.stringMatching(/already has/) });
  });
  it('No prod finds its sale the same way', () => {
    expect(findHeld(moved, 'sold', { rec: sale('b', 12) })).toEqual({ index: 2 });
    expect(findHeld(moved, 'sold', { rec: sale('b', 12, { alp: 5 }) })).toHaveProperty('error');
  });
});

it('a sale entered by hand keeps where it came from, and No prod, when it is edited', () => {
  const made = outsideSale({ source: 'referral', first: 'Kai', last: 'Sample', phone: '', company: '', at: et(10, 9), id: '1' }, form.sale!);
  if ('error' in made) throw new Error(made.error);
  const s = state({ sales: [withNoProd(made.ok, true, now)] });
  const out = ok(run(s, holdTarget(s, { from: 'sold', index: 0 }), 'sold', { sale: { ...form.sale!, alp: 2000 } })).sales[0];
  expect(out).toMatchObject({ source: 'referral', alp: 0, noProd: { alp: 2000 }, contactId: 'out-1', who: { list: 'Referral' } });
});
