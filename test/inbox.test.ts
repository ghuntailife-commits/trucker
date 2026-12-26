// Admin changes on another agent's Dispatch travel through their inbox (George, 2026-11-27). Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { applyInbox, diffState, isEmpty, mergeInbox } from '../src/app-store/inbox';
import { amendResult, type AmendState } from '../src/rules/amend';
import { withNoProd, type SaleRecord } from '../src/rules/results';
import type { Contact, LogEvent } from '../src/rules/types';

const c = (id: string, over: Partial<Contact> = {}) => ({ id, first: 'Avery', last: id, phone: '(214) 555-0150', dials: 0, notes: '', ...over }) as Contact;
const ev = (at: number, contactId: string) => ({ at, contactId, kind: 'Import' }) as LogEvent;
const st = (contacts: Contact[], log: LogEvent[] = []) => ({ contacts, log, sales: [] as number[], noSales: [] as number[], savedOrder: contacts.map(x => x.id) });

describe('admin changes through the inbox', () => {
  it('finds added, changed and removed contacts and new history', () => {
    const a = st([c('1'), c('2'), c('3')]);
    const b = st([c('1'), c('2', { notes: 'edited' }), c('4')], [ev(5, '4')]);
    const d = diffState(a, b);
    expect(d.contacts.map(x => x.id)).toEqual(['4']);
    expect(d.patches).toEqual([{ id: '2', set: { notes: 'edited' } }]);
    expect(d.removed).toEqual(['3']);
    expect(d.events).toHaveLength(1);
    expect(isEmpty(diffState(a, a))).toBe(true);
  });
  it('applies them on the agent\'s screen without losing the agent\'s own dials', () => {
    const agentNow = st([c('1', { dials: 4 }), c('2'), c('3')]);   // the agent dialed 1 meanwhile
    const box = mergeInbox(null, { contacts: [c('4')], removed: ['3'], changed: [c('2', { notes: 'edited' })], events: [ev(5, '4')] });
    const out = applyInbox(agentNow, box);
    expect(out.contacts.map(x => x.id)).toEqual(['1', '2', '4']);
    expect(out.contacts[0].dials).toBe(4);
    expect(out.contacts[1].notes).toBe('edited');
    expect(out.savedOrder).toEqual(['1', '2', '4']);
    expect(applyInbox(out, box).contacts).toHaveLength(3);   // applying twice adds nothing
  });
  it('a later edit of the same contact wins when changes pile up', () => {
    const box = mergeInbox(mergeInbox(null, { contacts: [], removed: [], changed: [c('2', { notes: 'a' })] }), { contacts: [], removed: [], changed: [c('2', { notes: 'b' })] });
    expect(box.changed!.map(x => x.notes)).toEqual(['b']);
  });
  it('an admin screen opened earlier only sends the fields it changed, so it never undoes the agent\'s newer result', () => {
    const adminLoaded = st([c('1', { phone: '' })]);
    const adminNow = st([c('1', { phone: '(214) 555-0199' })]);            // the admin added a number
    const box = mergeInbox(null, diffState(adminLoaded, adminNow));
    const agentNow = st([c('1', { phone: '', tag: 'SCHEDULED PRESO', callAt: 99, dials: 3 })]);   // booked meanwhile
    const out = applyInbox(agentNow, box).contacts[0];
    expect(out.phone).toBe('(214) 555-0199');
    expect(out.tag).toBe('SCHEDULED PRESO');
    expect(out.callAt).toBe(99);
    expect(out.dials).toBe(3);
  });
  it('patches for the same contact pile up, later fields win, removed fields stay removed', () => {
    const box = mergeInbox(mergeInbox(null, { contacts: [], removed: [], patches: [{ id: '2', set: { notes: 'a', phone: 'x' } }] }),
      { contacts: [], removed: [], patches: [{ id: '2', set: { notes: 'b' }, unset: ['email'] }] });
    expect(box.patches).toEqual([{ id: '2', set: { notes: 'b', phone: 'x' }, unset: ['email'] }]);
    const out = applyInbox(st([c('2', { email: 'z@example.com' } as Partial<Contact>)]), box).contacts[0] as Contact & { email?: string };
    expect([out.notes, out.phone, out.email]).toEqual(['b', 'x', undefined]);
  });
});

describe('sales changed with View as reach the agent (George, 2026-12-26)', () => {
  const sale = (at: number, contactId: string, over: Partial<SaleRecord> = {}): SaleRecord => ({ at, contactId, alpType: 'Trial', alp: 1200, monthly: 100, wholeLife: 25000, adb: 0, email: '', note: '', calledInto: false, who: { first: 'Avery', last: contactId, phone: '', company: '', list: 'Truckers' }, ...over });
  const tag = (at: number, contactId: string, t = 'SOLD') => ({ at, contactId, kind: 'Tag', tag: t, list: '', first: '', last: '', phone: '', count: 1, dials: 1, reach: true }) as LogEvent;
  type S = AmendState & { savedOrder: string[] };
  const start = (): S => ({ contacts: [c('a', { tag: 'SOLD' }), c('b', { tag: 'SOLD' })], log: [tag(1000, 'a'), tag(2000, 'b')], sales: [sale(1000, 'a'), sale(2000, 'b')], noSales: [], savedOrder: ['a', 'b'] });
  const send = (from: S, to: Partial<S>, box: ReturnType<typeof mergeInbox> | null = null) => mergeInbox(box, JSON.parse(JSON.stringify(diffState(from, { ...from, ...to } as S))));
  const amend = (s: S, to: Parameters<typeof amendResult>[2], form: Parameters<typeof amendResult>[3], i = 0) => { const r = amendResult(s, { from: 'sold', index: i }, to, form, 9000, 'America/New_York'); if ('error' in r) throw new Error(r.error); return r.state; };
  const got = (s: S, box: ReturnType<typeof mergeInbox>) => applyInbox(s, box as never) as unknown as S;

  it('an edited sale replaces the old one, once, and applying it twice changes nothing', () => {
    const s = start(), box = send(s, amend(s, 'sold', { sale: { ...sale(0, ''), alpType: 'Standard', alp: 1500 } }));
    expect(isEmpty(box)).toBe(false);
    const out = got(s, box);
    expect(out.sales.map(x => [x.contactId, x.alpType, x.alp])).toEqual([['a', 'Standard', 1500], ['b', 'Trial', 1200]]);
    expect(out.log).toHaveLength(2);
    expect(got(out, box).sales).toEqual(out.sales);
  });
  it('No prod, and counting it again, both arrive', () => {
    const s = start(), off = { sales: [withNoProd(s.sales[0], true, 9000), s.sales[1]] }, one = send(s, off);
    expect(got(s, one).sales[0]).toMatchObject({ alp: 0, noProd: { alp: 1200 } });
    const two = send({ ...s, ...off }, { sales: [withNoProd(off.sales[0], false, 9500), s.sales[1]] }, one);
    expect(got(s, two).sales).toEqual(s.sales);
  });
  it('only the changed fields go, so the agent’s own newer note on that sale stays', () => {
    const s = start(), box = send(s, { sales: [{ ...s.sales[0], alp: 1500 }, s.sales[1]] });
    expect(got({ ...s, sales: [{ ...s.sales[0], note: 'signed today' }, s.sales[1]] }, box).sales[0]).toMatchObject({ alp: 1500, note: 'signed today' });
  });
  it('sold changed to not sold moves it, with its history line', () => {
    const s = start(), box = send(s, amend(s, 'presented', { noSale: { objections: [], reason: 'x', followUp: '', followUpNote: '' } as never })), out = got(s, box);
    expect([out.sales.map(x => x.contactId), out.noSales.map(x => x.contactId)]).toEqual([['b'], ['a']]);
    expect(out.log.filter(e => e.contactId === 'a')).toHaveLength(1);
    expect(out.log.find(e => e.contactId === 'a')!.tag).not.toBe('SOLD');
  });
  it('a sale added with an earlier date is the one that is sent', () => {
    const s = start(), out = got(s, send(s, { sales: [s.sales[0], sale(1500, 'new'), s.sales[1]] }));
    expect(out.sales.map(x => x.contactId)).toEqual(['a', 'new', 'b']);
  });
  it('a spouse’s policy added to an old sale arrives, and is edited on its own', () => {
    const s = start(), sp = sale(1000, 'a', { spouse: true, alp: 300 }), one = send(s, { sales: [s.sales[0], sp, s.sales[1]] }), with1 = { ...s, sales: [s.sales[0], sp, s.sales[1]] };
    const out = got(s, send(with1, { sales: [s.sales[0], { ...sp, alp: 400 }, s.sales[1]] }, one));
    expect(out.sales.map(x => [x.contactId, !!x.spouse, x.alp])).toEqual([['a', false, 1200], ['a', true, 400], ['b', false, 1200]]);
  });
  it('taking a sale out and undoing it, before the agent’s screen picks it up, leaves it in', () => {
    const s = start(), out1 = { ...s, sales: [s.sales[1]] }, box = send(out1, { sales: s.sales }, send(s, out1));
    expect(got(s, box).sales).toEqual(s.sales);
    expect(got(s, send(s, out1)).sales.map(x => x.contactId)).toEqual(['b']);
  });
  it('an edit to a sale the agent already took out does not bring it back', () => {
    const s = start(), box = send(s, { sales: [{ ...s.sales[0], alp: 1500 }, s.sales[1]] });
    expect(got({ ...s, sales: [s.sales[1]] }, box).sales.map(x => x.contactId)).toEqual(['b']);
  });
});
