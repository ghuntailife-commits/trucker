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

import { coverageKind, insuredBriefs, ownerPayerOf } from '../src/pos/policy';
describe('POS insured briefs (made-up people)', () => {
  it('splits whole life, term and accidental; terminal illness counts for nothing', () => {
    expect(['WLR3MN', 'ADB', 'TERM ILL', 'WP', 'CTR', 'TERM20'].map(coverageKind)).toEqual(['wl', 'acc', null, null, 'term', 'term']);
  });
  it('one brief per insured, owner and payer from the policy, blank owner shown blank', () => {
    const plan = (plan: string, coverage: number) => ({ plan, coverage, annPrem: 0, cease: '', age: '' });
    const c = { id: 'x', pos: { policies: [
      pol({ policyNumber: '1', name: 'TESTER, NICHOLAS', first: 'NICHOLAS', last: 'TESTER', plans: [plan('WLR3MN', 20000), plan('ADB', 200000), plan('TERM ILL', 20000)], fields: { MonthlyBilling: '64.32', Stage: 'Active', IssueDate: '04/27/24' } }),
      pol({ policyNumber: '2', name: 'TESTER, NICK', first: 'NICK', last: 'TESTER', plans: [plan('LWLRMN', 30000), plan('ADB', 50000)], fields: { MonthlyBilling: '48.41', Stage: 'Active', IssueDate: '10/14/16' } }),
      pol({ policyNumber: '3', name: 'TESTER, KID', first: 'KID', last: 'TESTER', owner: 'TESTER JANE', payer: 'TESTER NICHOLAS', plans: [plan('LWLRFS', 10000)], fields: { MonthlyBilling: '6.24', Stage: 'Active' } }),
    ] } } as never;
    const b = insuredBriefs(c, new Date('2026-12-21').getTime());
    expect(b.length).toBe(2);
    expect(b[0]).toMatchObject({ wl: 50000, acc: 250000, term: 0, active: 2, owners: [] });
    expect(Math.round(b[0].monthly * 100)).toBe(11273);
    expect(new Date(b[0].since!).getFullYear()).toBe(2016);
    expect(b[1]).toMatchObject({ owners: ['Jane Tester'], payers: ['Nicholas Tester'] });
    expect(ownerPayerOf(c, 'Nicholas Tester')).toEqual({ owner: 2, payer: 3 });
    expect(ownerPayerOf(c, 'Nicholas Tester', 'recorded')).toEqual({ owner: 0, payer: 1 });
  });
});

import { relationGuess, type InsuredBrief } from '../src/pos/policy';
describe('POS relationship guesses (made-up people)', () => {
  const br = (o: Partial<InsuredBrief>): InsuredBrief => ({ name: '', age: '', dob: '', owners: [], payers: [], active: 1, lapsed: 0, pending: 0, wl: 0, term: 0, acc: 0, monthly: 0, since: null, gender: '', benes: [], spouse: '', ...o });
  const dad = br({ name: 'Nicholas Tester', age: '40', gender: 'Male', benes: ['JANE TESTER'] });
  it('guesses wife, son and mother', () => {
    expect(relationGuess(dad, br({ name: 'Jane Tester', age: '39', gender: 'Female', benes: ['NICK'] }))).toBe('Wife');
    expect(relationGuess(dad, br({ name: 'Kid Tester', age: '13', gender: 'Male', owners: ['Nicholas Tester'] }))).toBe('Son');
    expect(relationGuess(dad, br({ name: 'Ann Tester', age: '68', gender: 'Female' }))).toBe('');
    expect(relationGuess(br({ name: 'Kid Tester', age: '20', gender: 'Male', owners: ['Ann Tester'] }), br({ name: 'Ann Tester', age: '50', gender: 'Female' }))).toBe('Mother');
  });
});
