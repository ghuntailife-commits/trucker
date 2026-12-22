import { describe, expect, it } from 'vitest';
import { addNumber, allNumbers, callable, needsFixing, parsePolicies, peopleOf, planPosImport, posImportChanges, removeNumber, renamePerson, setNumber } from '../src/pos/policy';
import { TAGS } from '../src/rules/tags';
import type { Contact } from '../src/rules/types';

// Made-up policy text. A repeat import every two weeks must keep what the agent did in between (George, 2026-12-22).
const page = (id: string, o: { first?: string; last?: string; phone?: string; street?: string; owner?: string; assoc?: boolean } = {}) => {
  const { first = 'AVERY', last = 'LANE', phone = '3055550132', street = '20 TEST ST', owner = '' } = o;
  return `${o.assoc ? 'Associated Household Policies' : `Policy Details\n${last}, ${first} 40 Female\nOwner(s):\n${last}, ${first}`}
Insured
${last} ${first}
${street} MIAMI FL 33127
Mobile: ${phone}
Owner: ${owner}
MonthlyBilling 10.00
PolicyNumber ${id}
Stage Active
Plan Coverage AnnPrem Cease Age
WLEX4FN 10000.00 120.00 01/50 40
Comments: Sample
Requirements:`;
};
let n = 0;
const plan = (text: string, contacts: Contact[] = []) => planPosImport(parsePolicies(text, 1), contacts, { now: 1, nextId: () => `h${++n}` });
const first = (text: string) => posImportChanges(plan(text)).added[0];
const again = (c: Contact, text: string) => posImportChanges(plan(text, [c])).changed[0];
const nums = (c: Contact) => allNumbers(c).map(x => x.n.num);

describe('repeat POS import keeps the agent’s corrections', () => {
  it('a corrected number stays corrected', () => {
    const c = first(page('7000001'));
    const fixed = setNumber(c, allNumbers(c)[0].n.id, { num: '3055550777' });
    expect(nums(again(fixed, page('7000001')))).toEqual(['3055550777']);
  });
  it('a removed number stays removed, unless the agent adds it back', () => {
    const c = first(page('7000001'));
    const removed = removeNumber(c, allNumbers(c)[0].n.id);
    expect(again(removed, page('7000001')).phone).toBe('');
    const back = addNumber(removed, peopleOf(removed)[0].id, '3055550132');
    expect(nums(again(back, page('7000001')))).toEqual(['3055550132']);
  });
  it('a new number on the policy is still added', () => {
    const c = first(page('7000001'));
    expect(nums(again(removeNumber(c, allNumbers(c)[0].n.id), page('7000001', { phone: '3055550888' })))).toEqual(['3055550888']);
  });
  it('a removed DO NOT CALL slot does not come back', () => {
    const c = first(page('7000001', { phone: 'DO NOT CALL' }));
    expect(needsFixing(c)).toBe(1);
    expect(needsFixing(again(removeNumber(c, allNumbers(c)[0].n.id), page('7000001', { phone: 'DO NOT CALL' })))).toBe(0);
  });
  it('a renamed person is not added twice', () => {
    const c = first(page('7000001'));
    expect(peopleOf(again(renamePerson(c, peopleOf(c)[0].id, 'Ava Stone'), page('7000001'))).map(p => p.name)).toEqual(['Ava Stone']);
  });
  it('a policy missing from the next import is kept as it was', () => {
    const c = first(`${page('7000001')}\n${page('7000002', { first: 'RILEY', assoc: true })}`);
    const next = again(c, page('7000001'));
    expect(next.pos!.policies.map(p => [p.policyNumber, p.fields.Stage])).toEqual([['7000001', 'Active'], ['7000002', 'Active']]);
  });
});

describe('POS import and other people', () => {
  const homes = (...pages: string[]) => new Set(plan(pages.join('\n\nINBOX\n\n')).map(l => l.contact?.id)).size;
  it('a shared address or phone alone never joins two families, and the preview says so', () => {
    const other = { first: 'JORDAN', last: 'WELLS' };
    expect(homes(page('7000001'), page('7000002', { ...other, phone: '3055550199' }))).toBe(2);
    expect(homes(page('7000001'), page('7000002', { ...other, street: '9 OAK ST' }))).toBe(2);
    expect(plan(`${page('7000001')}\n\nINBOX\n\n${page('7000002', other)}`)[1].result).toMatch(/shares a phone or address with Avery Lane, kept apart/);
  });
  it('the same last name, a named owner or Impact’s own household list still joins', () => {
    expect(homes(page('7000001'), page('7000002', { first: 'RILEY' }))).toBe(1);
    expect(homes(page('7000001'), page('7000002', { first: 'JORDAN', last: 'WELLS', owner: 'LANE AVERY' }))).toBe(1);
    expect(new Set(plan(`${page('7000001')}\n${page('7000002', { first: 'JORDAN', last: 'WELLS', assoc: true })}`).map(l => l.contact?.id)).size).toBe(1);
  });
  it('finds the right family when two share an address', () => {
    const { added } = posImportChanges(plan(`${page('7000001')}\n\nINBOX\n\n${page('7000002', { first: 'JORDAN', last: 'WELLS', phone: '3055550199' })}`));
    const l = plan(page('7000003', { first: 'RILEY', phone: '3055550188' }), added)[0];
    expect([l.action, l.contact?.last]).toEqual(['add', 'Lane']);
  });
  it('leaves off a number that asked not to be called on any list', () => {
    const blocked = { id: 't1', list: 'Truckers', tag: TAGS.dnc, phone: '305-555-0132', backup: '', seq: 1, notes: '' } as unknown as Contact;
    const [l] = plan(page('7000001'), [blocked]);
    expect(callable(l.contact!)).toEqual([]);
    expect(l.result).toMatch(/Do Not Call is left off/);
    expect(l.contact!.pos!.policies[0].mobile).toBe('3055550132');
  });
});
