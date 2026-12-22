import { describe, expect, it } from 'vitest';
import { addNumber, allNumbers, callable, dialBlock, dncFromLog, isStopped, LEAVE_OUT, markNumber, movedPolicies, needsFixing, NEW_HOME, parsePolicies, peopleOf, planPosImport, posAfterPress, posImportChanges, removeNumber, renamePerson, setNumber, startNumber } from '../src/pos/policy';
import { keepOptOut, optOutNumbers } from '../src/optout/optOut';
import { TAGS } from '../src/rules/tags';
import type { Contact, LogEvent } from '../src/rules/types';

// Made-up policy text. A repeat import every two weeks must keep what the agent did in between (George, 2026-12-22).
const page = (id: string, o: { first?: string; last?: string; phone?: string; home?: string; zip?: string; street?: string; owner?: string; assoc?: boolean } = {}) => {
  const { first = 'AVERY', last = 'LANE', phone = '3055550132', street = '20 TEST ST', owner = '' } = o;
  return `${o.assoc ? 'Associated Household Policies' : `Policy Details\n${last}, ${first} 40 Female\nOwner(s):\n${last}, ${first}`}
Insured
${last} ${first}
${street} MIAMI FL ${o.zip ?? '33127'}
Home: ${o.home ?? ''}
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
const plan = (text: string, contacts: Contact[] = [], o: { picks?: Record<string, string>; dnc?: string[] } = {}) => planPosImport(parsePolicies(text, 1), contacts, { now: 1, nextId: () => `h${++n}`, ...o });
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
  it('the same name and ZIP alone never joins', () => {
    const [l] = plan(page('7000002', { phone: '3055550199', street: '9 OAK ST' }), [first(page('7000001'))]);
    expect(l.action).toBe('new');
    expect(l.result).toMatch(/same name and ZIP as Avery Lane, kept apart/);
    expect(homes(page('7000001', { zip: '' }), page('7000002', { zip: '', phone: '3055550199', street: '9 OAK ST' }))).toBe(2);
  });
});

const X = '3055550132', W = '3055550777', DNC = { phone: 'DO NOT CALL' };
const id = (c: Contact, num: string) => allNumbers(c).find(x => x.n.num === num)!.n.id;
const pages = (...p: string[]) => p.join('\n\nINBOX\n\n');

describe('Impact DO NOT CALL means the number was wrong', () => {
  it('the old number leaves the rotation and its field asks for a new one', () => {
    const c = markNumber(first(page('7000001')), id(first(page('7000001')), X), 'noanswer', 5);
    const worked = { ...markNumber(first(page('7000001')), '', 'noanswer', 5), dials: 4, tag: TAGS.callback, notes: 'spoke to her' };
    const w = markNumber(worked, id(worked, X), 'vm', 9);
    const next = again(w, page('7000001', DNC));
    expect(callable(next)).toEqual([]);
    expect([next.phone, next.backup, needsFixing(next)]).toEqual(['', '', 1]);
    expect(allNumbers(next)[0].n).toMatchObject({ label: 'Mobile', formText: 'DO NOT CALL', past: [{ num: X, why: 'impact', tries: 1, last: { at: 9, result: 'vm' } }] });
    expect([next.id, next.dials, next.tag, next.notes, next.pos!.stop]).toEqual([w.id, 4, TAGS.callback, 'spoke to her', undefined]);
    expect(dialBlock(next, X)).toMatch(/taken off/);
    expect(c.phone).toBe(X);
  });
  it('says so in the preview', () => {
    expect(plan(page('7000001', DNC), [first(page('7000001'))])[0].result).toMatch(/Mobile number is wrong and needs a new one/);
  });
  it('stays that way for every later import, even if the wrong number comes back on the page', () => {
    let c = again(first(page('7000001')), page('7000001', DNC));
    for (const o of [DNC, {}, DNC, {}]) { c = again(c, page('7000001', o)); expect([callable(c).length, needsFixing(c), allNumbers(c).length]).toEqual([0, 1, 1]); }
  });
  it('keeps the number the agent put in, through every later import', () => {
    let c = again(first(page('7000001')), page('7000001', DNC));
    c = setNumber(c, allNumbers(c)[0].n.id, { num: W, label: 'Mobile' });
    for (const o of [DNC, {}, DNC]) { c = again(c, page('7000001', o)); expect([nums(c), needsFixing(c), c.phone]).toEqual([[W], 0, W]); }
  });
  it('leaves a number the agent had already corrected, also when they relabeled it', () => {
    const c = first(page('7000001'));
    const fixed = setNumber(c, id(c, X), { num: W, label: 'Work' });
    let next = again(fixed, page('7000001', DNC));
    expect([nums(next), needsFixing(next)]).toEqual([[W], 0]);
    next = again(next, page('7000001', DNC));
    expect([nums(next), needsFixing(next)]).toEqual([[W], 0]);
    const relabeled = again(again(setNumber(c, id(c, X), { label: 'Home' }), page('7000001', DNC)), page('7000001', DNC));
    expect([callable(relabeled).length, needsFixing(relabeled)]).toEqual([0, 1]);
  });
  it('keeps the other numbers in the household, and ones the agent added', () => {
    let c = first(page('7000001', { home: '3055550140' }));
    c = addNumber(c, peopleOf(c)[0].id, W);
    c = again(c, page('7000001', { ...DNC, home: '3055550140' }));
    expect(callable(c).map(x => x.n.num).sort()).toEqual(['3055550140', W]);
    expect(needsFixing(c)).toBe(1);
  });
  it('one line to fix when two policies carried the number, and the other policy does not bring it back', () => {
    const both = (o: object) => `${page('7000001', o)}\n${page('7000002', { ...o, first: 'RILEY', assoc: true })}`;
    const c = first(both({}));
    const one = again(c, `${page('7000001', DNC)}\n${page('7000002', { first: 'RILEY', assoc: true })}`);
    expect([callable(one).length, needsFixing(one)]).toEqual([0, 1]);
    const two = again(again(c, both(DNC)), both(DNC));
    expect([callable(two).length, needsFixing(two)]).toEqual([0, 1]);
    const fixed = again(setNumber(two, allNumbers(two).find(x => !x.n.num)!.n.id, { num: W }), both(DNC));
    expect([nums(fixed), needsFixing(fixed)]).toEqual([[W], 0]);
  });
  it('a number still listed in the policy’s other field stays; only the wrong field needs one', () => {
    const c = again(first(page('7000001')), page('7000001', { ...DNC, home: X }));
    expect([callable(c).map(x => x.n.num), needsFixing(c)]).toEqual([[X], 1]);
  });
  it('a new number on the form fills the line that was waiting', () => {
    const c = again(again(first(page('7000001')), page('7000001', DNC)), page('7000001', { phone: W }));
    expect([nums(c), needsFixing(c)]).toEqual([[W], 0]);
  });
  it('an agent can put the number back if it was right after all', () => {
    let c = again(first(page('7000001')), page('7000001', DNC));
    c = setNumber(c, allNumbers(c)[0].n.id, { num: X });
    expect([callable(again(c, page('7000001', DNC))).length, dialBlock(c, X)]).toEqual([1, '']);
  });
});

describe('people who asked not to be called', () => {
  const asked = (over: Partial<Contact> = {}) => ({ id: 't1', list: 'Truckers', tag: TAGS.dnc, phone: '305-555-0132', backup: '', seq: 1, notes: '', ...over }) as unknown as Contact;
  it('a new household keeps the number to see, never to dial', () => {
    const [l] = plan(page('7000001'), [asked()]);
    expect([callable(l.contact!), l.contact!.phone, isStopped(l.contact!, X), needsFixing(l.contact!)]).toEqual([[], '', true, 0]);
    expect(l.result).toMatch(/Do Not Call will not be dialed/);
    expect(l.contact!.pos!.policies[0].mobile).toBe(X);
  });
  it('checks numbers already on the household: main, backup and the rest', () => {
    let c = first(page('7000001', { home: '3055550140' }));
    c = addNumber(addNumber(c, peopleOf(c)[0].id, W), peopleOf(c)[0].id, '3055550888');
    const [l] = plan(page('7000001', { home: '3055550140' }), [c, asked(), asked({ id: 't2', phone: '', backup: '(305) 555-0777' }), asked({ id: 't3', phone: '3055550140' })]);
    expect(callable(l.contact!).map(x => x.n.num)).toEqual(['3055550888']);
    expect([l.contact!.phone, l.contact!.backup]).toEqual(['3055550888', '']);
  });
  it('stays after the other contact has left the agent’s lists, and when the number is removed and added again', () => {
    const c = plan(page('7000001'), [first(page('7000001')), asked()])[0].contact!;
    let next = again(c, page('7000001'));
    expect(callable(next)).toEqual([]);
    next = removeNumber(next, id(next, X));
    next = addNumber(next, peopleOf(next)[0].id, X);
    expect([callable(next), dialBlock(next, X)]).toEqual([[], 'is on Do Not Call']);
  });
  it('reads the library and the agent’s own history', () => {
    const log = [{ kind: 'Tag', tag: TAGS.dnc, contactId: 'left', phone: '305-555-0132' }, { kind: 'Tag', tag: TAGS.dnc, contactId: 't9', phone: '3055550999' }] as unknown as LogEvent[];
    expect(dncFromLog(log, [asked({ id: 't9', tag: '' })])).toEqual([X]);
    expect(callable(plan(page('7000001'), [first(page('7000001'))], { dnc: ['305-555-0132'] })[0].contact!)).toEqual([]);
  });
  it('is separate from a wrong number: both marks are kept', () => {
    const c = plan(page('7000001'), [first(page('7000001')), asked()])[0].contact!;
    const next = again(c, page('7000001', DNC));
    expect([needsFixing(next), next.pos!.stop]).toEqual([1, [X]]);
    expect(callable(setNumber(next, allNumbers(next)[0].n.id, { num: X }))).toEqual([]);
  });
  it('a household marked Do Not Call itself keeps its own tag and numbers', () => {
    const c = { ...first(page('7000001')), tag: TAGS.dnc };
    const x = again(c, page('7000001'));
    expect(x).toMatchObject({ tag: TAGS.dnc, phone: X });
    expect(nums(x)).toEqual([X]);
  });
  it('a household marked Do Not Call itself can never be dialed, before or after a repeat import', () => {
    const c = { ...first(page('7000001', { home: '3055550140' })), tag: TAGS.dnc, notes: 'kept' };
    for (const x of [c, again(c, page('7000001', { home: '3055550140' })), again(again(c, page('7000001')), page('7000001'))]) {
      expect(callable(x)).toEqual([]);
      for (const n of allNumbers(x)) expect(dialBlock(x, n.n.num)).toMatch(/is on Do Not Call.*does not say which number/);
      expect(dialBlock(x, '3055550999')).toMatch(/is on Do Not Call/);   // a new number typed on the keypad too
      expect([x.tag, x.notes]).toEqual([TAGS.dnc, 'kept']);
    }
    const [l] = plan(page('7000001'), [c]);
    expect(l.result).toMatch(/household is on Do Not Call\. The mark does not say which number/);
  });
  it('a number added by the import or by hand does not open a Do Not Call household', () => {
    const c = { ...first(page('7000001')), tag: TAGS.dnc };
    const x = again(c, page('7000001', { home: '3055550888' }));
    expect(nums(x).sort()).toEqual([X, '3055550888'].sort());
    expect(callable(addNumber(x, peopleOf(x)[0].id, '3055550777'))).toEqual([]);
  });
  it('the Do Not Call result on a POS call blocks the household and keeps its numbers and history', () => {
    const c = first(page('7000001')), r = posAfterPress(c, { ...c, tag: TAGS.dnc }, 'dnc', 5);
    expect([callable(r), r.phone, allNumbers(r)[0].n.last]).toEqual([[], X, { at: 5, result: 'reached' }]);
  });
  it('a policy that moves to a new household, or a new phone owner, does not free the number', () => {
    const c = { ...first(page('7000001')), tag: TAGS.dnc };
    const l = plan(page('7000009', { first: 'DREW', last: 'STONE', street: '9 OAK ST' }), [c])[0];
    expect([l.action, callable(l.contact!), l.contact!.phone]).toEqual(['new', [], '']);
  });
  it('replacing the number on a Do Not Call household keeps the old number off for everyone', () => {
    const c = { ...first(page('7000001')), tag: TAGS.dnc }, e = keepOptOut(c, setNumber(c, allNumbers(c)[0].n.id, { num: '3055550777' }), 9);
    expect([callable(e), [...optOutNumbers([e])].sort()]).toEqual([[], [X, '3055550777'].sort()]);
    expect(callable(plan(page('7000009', { first: 'DREW', last: 'STONE', street: '9 OAK ST' }), [e])[0].contact!)).toEqual([]);
  });
});

describe('households that could be more than one', () => {
  const two = () => [first(page('7000001', { first: 'RILEY' })), first(page('7000002', { first: 'JORDAN' }))];
  const text = page('7000003', { first: 'CASEY' });
  it('is held for review whatever the order, and nothing is saved', () => {
    const [a, b] = two();
    for (const cs of [[a, b], [b, a]]) {
      const [l] = plan(text, cs);
      expect([l.action, l.contact, l.dest]).toEqual(['review', undefined, undefined]);
      expect(l.options!.map(o => o.dest).sort()).toEqual([a.id, b.id, NEW_HOME, LEAVE_OUT].sort());
      expect(posImportChanges([l])).toEqual({ added: [], changed: [] });
    }
  });
  it('goes where the agent says, while that is still a choice', () => {
    const [a, b] = two();
    expect(plan(text, [a, b], { picks: { 7000003: b.id } })[0]).toMatchObject({ action: 'add', dest: b.id });
    expect(plan(text, [a, b], { picks: { 7000003: NEW_HOME } })[0].action).toBe('new');
    expect(plan(text, [a, b], { picks: { 7000003: LEAVE_OUT } })[0].action).toBe('skip');
    expect(plan(text, [a, b], { picks: { 7000003: 'someone-else' } })[0].action).toBe('review');
  });
  it('the order of the pasted policies does not change where a new one goes', () => {
    const cs = [first(page('7000001')), first(page('7000002', { first: 'RILEY', phone: '3055550199', street: '9 OAK ST' }))];
    const wrong = page('7000001', { phone: 'DO NOT CALL' }), next = page('7000003', { first: 'CASEY', street: '9 OAK ST' });
    for (const t of [pages(wrong, next), pages(next, wrong)]) expect(plan(t, cs).find(l => l.policyNumber === '7000003')).toMatchObject({ action: 'add', dest: cs[1].id });
  });
  it('the insured already in exactly one of them settles it', () => {
    const [a, b] = two();
    for (const cs of [[a, b], [b, a]]) expect(plan(page('7000003', { first: 'JORDAN' }), cs)[0]).toMatchObject({ action: 'add', dest: b.id });
  });
  it('Impact’s own household list settles it, read either way', () => {
    const [a, b] = two();
    expect(plan(`${page('7000002', { first: 'JORDAN' })}\n${page('7000003', { first: 'CASEY', assoc: true })}`, [a, b]).map(l => l.dest)).toEqual([b.id, b.id]);
    expect(plan(`${text}\n${page('7000002', { first: 'JORDAN', assoc: true })}`, [a, b]).map(l => l.dest)).toEqual([b.id, b.id]);
  });
  it('holds the policies listed under a held one, and moves them with it', () => {
    const [a, b] = two(), t = `${text}\n${page('7000004', { first: 'DREW', assoc: true })}`;
    expect(plan(t, [a, b]).map(l => l.action)).toEqual(['review', 'review']);
    expect(plan(t, [a, b], { picks: { 7000003: a.id } }).map(l => l.dest)).toEqual([a.id, a.id]);
  });
  it('a policy saved on two households is held', () => {
    const a = first(page('7000001')), b = { ...first(page('7000001')), id: 'copy' };
    expect(plan(page('7000001'), [a, b])[0]).toEqual(expect.objectContaining({ action: 'review' }));
  });
});

describe('changes between the preview and Save', () => {
  it('sees another household even when every word is the same', () => {
    const a = first(page('7000001')), b = { ...a, id: 'other' };
    const before = plan(page('7000001'), [a]), after = plan(page('7000001'), [b]);
    expect(before[0].result).toBe(after[0].result);
    expect([...movedPolicies(before, after)]).toEqual(['7000001']);
  });
  it('sees new households grouped another way, but not new ids', () => {
    const t = pages(page('7000001'), page('7000002', { first: 'RILEY' }));
    expect(movedPolicies(plan(t), plan(t)).size).toBe(0);
    const apart = pages(page('7000001'), page('7000002', { first: 'RILEY', phone: '3055550199', street: '9 OAK ST' }));
    expect([...movedPolicies(plan(t), plan(apart))]).toEqual(['7000002']);
  });
  it('sees a match that has become unclear', () => {
    const a = first(page('7000001', { first: 'RILEY' })), b = first(page('7000002', { first: 'JORDAN' })), t = page('7000003', { first: 'CASEY' });
    expect([...movedPolicies(plan(t, [a]), plan(t, [a, b]))]).toEqual(['7000003']);
  });
  it('keeps calls, notes, results, appointments and corrections made after the preview', () => {
    const c = first(page('7000001', { home: '3055550140' })), before = plan(page('7000001', { ...DNC, home: '3055550140' }), [c]);
    let w = setNumber(startNumber(c, id(c, X)), id(c, X), { num: W });
    w = { ...markNumber(w, id(w, W), 'reached', 50), dials: 2, lastDialed: 50, tag: TAGS.scheduled, callAt: 999, notes: `${w.notes} | wants a review` };
    const after = plan(page('7000001', { ...DNC, home: '3055550140' }), [w]);
    expect(movedPolicies(before, after).size).toBe(0);
    const s = posImportChanges(after).changed[0];
    expect(s).toMatchObject({ id: c.id, dials: 2, lastDialed: 50, tag: TAGS.scheduled, callAt: 999, notes: w.notes });
    expect(allNumbers(s).find(x => x.n.num === W)!.n).toMatchObject({ tries: 1, last: { at: 50, result: 'reached' } });
    expect(needsFixing(s)).toBe(0);
  });
  it('keeps a number typed on the contact itself', () => {
    expect(nums(again({ ...first(page('7000001')), backup: '(305) 555-0777' }, page('7000001')))).toEqual([X, W]);
  });
});

describe('twenty imports, two weeks apart', () => {
  it('changes nothing the agent did', () => {
    const t = `${page('7000001', { home: '3055550140' })}\n${page('7000002', { first: 'RILEY', phone: '3055550150', assoc: true })}`;
    let c = first(t);
    c = setNumber(c, id(c, X), { num: W });
    c = removeNumber(c, id(c, '3055550150'));
    c = renamePerson(c, peopleOf(c).find(p => p.name === 'Riley Lane')!.id, 'Ree Stone');
    c = { ...markNumber(c, id(c, '3055550140'), 'wrong', 7), dials: 6, tag: TAGS.callback, callAt: 77 };
    const start = JSON.stringify({ ...c, pos: { ...c.pos, policies: 0 } });
    for (let i = 0; i < 20; i++) {
      const p = plan(`${t}\n\nINBOX\n\n${page('7000001')}`, [c]);
      expect(p.map(l => l.action)).toEqual(['update', 'update']);
      c = posImportChanges(p).changed[0];
    }
    expect(JSON.parse(JSON.stringify({ ...c, pos: { ...c.pos, policies: 0 } }))).toEqual(JSON.parse(start));
    expect(c.pos!.policies).toHaveLength(2);
  });
});
