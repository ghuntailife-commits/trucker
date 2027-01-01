import { describe, expect, it } from 'vitest';
import { addFound, badToFind, doneLooking, inUse, withNewNumber } from '../src/contacts/badNumbers';
import { backupTry, disposition } from '../src/rules/engine';
import { TAGS } from '../src/rules/tags';
import type { Contact } from '../src/rules/types';

// Made-up people and numbers.
const A = '(305) 555-0101', B = '(305) 555-0102', C = '(305) 555-0103', T = 1_800_000_000_000, TZ = 'America/New_York';
const who = (o: Partial<Contact> = {}) => ({ id: 'c1', list: 'Florida', tag: '', dials: 1, first: 'Avery', last: 'Lane', phone: A, backup: '', notes: '', company: '', city: '', state: 'FL', job: '',
  linkedin: '', zone: '', status: '', callAt: null, lastDialed: 1, newNumberMark: null, callbackTries: 0, noShowTries: 0, swapMemo: null, seq: 1, ...o }) as Contact;
const bad = (o: Partial<Contact> = {}) => disposition(who(o), TAGS.bad, T).contact;

describe('bad numbers in one place', () => {
  it('the only number, and a main one the backup took over from', () => {
    expect([badToFind(bad()), inUse(bad())]).toEqual([['3055550101'], '']);
    expect([badToFind(bad({ backup: B })), inUse(bad({ backup: B }))]).toEqual([['3055550101'], B]);
  });
  it('a bad backup counts too', () => expect(badToFind(backupTry(who({ backup: B }), 'bad', T).contact)).toEqual(['3055550102']));
  it('not for Do Not Call, or when nothing is bad', () => {
    expect([badToFind(who()), badToFind({ ...bad({ backup: B }), tag: TAGS.dnc })]).toEqual([[], []]);
  });
  it('the found number becomes the main one, the working one the backup, and it leaves the list', () => {
    for (const [c, backup] of [[bad({ backup: B }), B], [bad(), '']] as const) {
      const r = addFound(c, '305-555-0103', [c], T, TZ) as { contact: Contact }, x = withNewNumber(c, r.contact);
      expect([x.phone, x.backup, x.tag, badToFind(x)]).toEqual([C, backup, '', []]);
      expect(x.notes).toContain(`Bad number: ${A}`);
    }
  });
  it('refuses the bad number, a short one and someone else’s', () => {
    const c = bad({ backup: B }), other = who({ id: 'o', first: 'Sam', phone: C });
    for (const n of [A, '305', B, C]) expect(addFound(c, n, [c, other], T, TZ)).toHaveProperty('error');
  });
  it('moving the backup up is not a new number', () => { const c = who({ backup: B }); expect(withNewNumber(c, { ...c, phone: B, backup: A })).not.toHaveProperty('badDone'); expect(badToFind(bad({ backup: B })).length).toBe(1); });
  it('stop looking takes it off, and a later bad number brings it back', () => {
    const c = doneLooking(bad({ backup: B }));
    expect(badToFind(c)).toEqual([]);
    expect(badToFind(disposition(c, TAGS.bad, T).contact)).toEqual(['3055550102']);
  });
});
