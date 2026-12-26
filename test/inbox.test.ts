// Admin changes on another agent's Dispatch travel through their inbox (George, 2026-11-27). Made-up contacts only.
import { describe, expect, it } from 'vitest';
import { applyInbox, diffState, isEmpty, mergeInbox, minusInbox } from '../src/app-store/inbox';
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
    expect(d.patches).toEqual([{ id: '2', set: { notes: 'edited' }, notesWas: '' }]);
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
  it('keeps what the agent wrote in the notes meanwhile', () => {
    const box = mergeInbox(null, diffState(st([c('1', { notes: 'old' })]), st([c('1', { notes: 'old | from the office' })])));
    const out = applyInbox(st([c('1', { notes: 'old | from the agent' })]), box);
    expect(out.contacts[0].notes).toBe('old | from the agent | from the office');
    expect(applyInbox(out, box).contacts[0].notes).toBe(out.contacts[0].notes);
  });
  it('a sale waiting twice is added once, and taking off what was added keeps what came since', () => {
    const sale: object = { at: 5, contactId: '1' }, first = { contacts: [c('4')], removed: ['3'], sales: [sale, { ...sale }], events: [ev(5, '4'), ev(5, '4')] };
    const out = applyInbox({ ...st([c('1')]), sales: [] as object[], noSales: [] as object[] }, first);
    expect([out.sales.length, out.log.length]).toEqual([1, 1]);
    const left = minusInbox(mergeInbox(first, { contacts: [c('5')], removed: [], events: [ev(6, '5')] }), first);
    expect([left.contacts.map(x => x.id), left.removed, left.events!.length, left.sales]).toEqual([['5'], [], 1, []]);
    expect(isEmpty(minusInbox(first, first))).toBe(true);
  });
  it('patches for the same contact pile up, later fields win, removed fields stay removed', () => {
    const box = mergeInbox(mergeInbox(null, { contacts: [], removed: [], patches: [{ id: '2', set: { notes: 'a', phone: 'x' } }] }),
      { contacts: [], removed: [], patches: [{ id: '2', set: { notes: 'b' }, unset: ['email'] }] });
    expect(box.patches).toEqual([{ id: '2', set: { notes: 'b', phone: 'x' }, unset: ['email'] }]);
    const out = applyInbox(st([c('2', { email: 'z@example.com' } as Partial<Contact>)]), box).contacts[0] as Contact & { email?: string };
    expect([out.notes, out.phone, out.email]).toEqual(['b', 'x', undefined]);
  });
});
