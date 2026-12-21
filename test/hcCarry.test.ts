import { describe, it, expect } from 'vitest';
import { orphanPhotoHomes } from '../src/library/hcCarry';
import type { LibraryContact, Handout } from '../src/library/library';

const lc = (id: string, first: string, phone: string, givenTo = ''): LibraryContact => ({ id, first, last: 'Testcard', phone, job: '', company: 'Local 99', city: '', state: 'TX', linkedin: '', backup: '', notes: '', givenTo, givenAt: null });

describe('hardcard photos left behind', () => {
  it('finds the library contact by the send record', () => {
    const h: Handout[] = [{ id: 'h1', at: 1, agent: 'amy', agentName: 'Amy', items: [{ libId: 'L1', contactId: 'a1' }] }];
    expect(orphanPhotoHomes(['a1'], 'amy', [lc('L1', 'Pat', '5125550101')], h, []).get('a1')).toEqual({ libId: 'L1' });
  });
  it('finds it by phone from the agent log, hardcards only', () => {
    const lib = [lc('L1', 'Pat', '5125550101'), lc('L2', 'Sam', '5125550102')];
    const log = [{ contactId: 'a1', first: 'Pat', last: 'Testcard', phone: '(512) 555-0101', list: 'Hardcards' }, { contactId: 'a2', first: 'Sam', last: 'Testcard', phone: '5125550102', list: 'Texas' }];
    const m = orphanPhotoHomes(['a1', 'a2', 'a3'], 'amy', lib, [], log);
    expect(m.get('a1')).toEqual({ libId: 'L1' }); expect(m.has('a2')).toBe(false); expect(m.has('a3')).toBe(false);
  });
  it('follows it to the agent who has it now', () => {
    const h: Handout[] = [{ id: 'h1', at: 1, agent: 'amy', agentName: 'Amy', items: [{ libId: 'L1', contactId: 'a1' }] }, { id: 'h2', at: 2, agent: 'bob', agentName: 'Bob', items: [{ libId: 'L1', contactId: 'b1' }] }];
    expect(orphanPhotoHomes(['a1'], 'amy', [lc('L1', 'Pat', '5125550101', 'Bob')], h, []).get('a1')).toEqual({ libId: 'L1', agent: 'bob', contactId: 'b1' });
  });
  it('skips a name that matches two library contacts', () => {
    const lib = [lc('L1', 'Pat', ''), lc('L2', 'Pat', '')];
    expect(orphanPhotoHomes(['a1'], 'amy', lib, [], [{ contactId: 'a1', first: 'Pat', last: 'Testcard', phone: '', list: 'Hardcards' }]).size).toBe(0);
  });
});
