import { describe, it, expect } from 'vitest';
import { samePerson, peopleFromPolicies, policyStatus, isLapsed, type PosPolicy } from '../src/pos/policy';

const pol = (o: Partial<PosPolicy>): PosPolicy => ({ policyNumber: '1', name: '', first: '', last: '', age: '', gender: '', owners: '', dob: '', address: '', city: '', state: '', zip: '',
  home: '', mobile: '', email: '', payer: '', owner: '', beneficiary: '', spouseDob: '', spouseGender: '', spouseName: '', language: '',
  fields: {}, plans: [], comments: '', requirements: '', alerts: [], raw: '', ...o } as PosPolicy);

describe('POS names (made-up people)', () => {
  it('short and long first names are one person, Jr and Sr stay apart', () => {
    expect(samePerson('TESTER, NICK', 'TESTER, NICHOLAS')).toBe(true);
    expect(samePerson('TESTER, BILL', 'William Tester')).toBe(true);
    expect(samePerson('TESTER, JOHN JR', 'TESTER, JOHN')).toBe(false);
    expect(samePerson('TESTER, ANNA', 'TESTER, MARK')).toBe(false);
  });
  it('one person across policies; a first-name-only beneficiary joins the house member', () => {
    const people = peopleFromPolicies([
      pol({ policyNumber: '1', name: 'TESTER, NICHOLAS', first: 'NICHOLAS', last: 'TESTER', mobile: '5550001111', beneficiary: 'JANE TESTER' }),
      pol({ policyNumber: '2', name: 'TESTER, NICK', first: 'NICK', last: 'TESTER', beneficiary: 'JANE' }),
      pol({ policyNumber: '3', name: 'TESTER, KID', first: 'KID', last: 'TESTER', owner: 'TESTER JANE', payer: 'TESTER NICK', beneficiary: 'NICK' }),
    ]);
    expect(people.map(p => p.name).sort()).toEqual(['Jane Tester', 'Kid Tester', 'Nicholas Tester']);
  });
  it('withdrawn is not a lapsed policy', () => {
    const p = pol({ fields: { Stage: 'Lapsed', StatusCode: 'Withdrawn' } });
    expect(isLapsed(p)).toBe(false);
    expect(policyStatus(p)).toBe('Withdrawn');
  });
});
