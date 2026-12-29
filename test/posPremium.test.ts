// A bank draft client pays Impact's Special Billing (agency owner, 2026-12-29). Made-up policies.
import { describe, expect, it } from 'vitest';
import { houseFacts, insuredBriefs, monthlyOf, policyLine, type PosPolicy } from '../src/pos/policy';
import { policyFacts } from '../src/pos/brief';
import type { Contact } from '../src/rules/types';

const pol = (policyNumber: string, fields: Record<string, string>) => ({
  policyNumber, name: 'DOE, ANN', first: 'ANN', last: 'DOE', age: '50', gender: 'Female', dob: '', owners: '', owner: '', payer: '',
  beneficiary: '', address: '', street: '', city: '', state: '', zip: '', comments: '', requirements: '', alerts: [], phones: [],
  plans: [{ plan: 'WLR3FN', coverage: 10000, annPrem: 120, cease: '', age: '' }],
  fields: { Stage: 'Active', StatusCode: 'Normal premium-paying policy', ...fields },
}) as unknown as PosPolicy;
const draft = { FormCode: 'Bank Draft', BillingMode: 'Monthly' };
const billed = { FormCode: 'Direct Bill by Mail', BillingMode: 'Monthly' };
const amounts = { SpecialBilling: '50.35', MonthlyBilling: '54.38', AnnualBilling: '604.14' };

describe('premium on a policy', () => {
  it('is the drafted amount on bank draft and the monthly bill otherwise', () => {
    expect(monthlyOf(pol('1', { ...draft, ...amounts }))).toBe(50.35);
    expect(monthlyOf(pol('1', { ...billed, ...amounts }))).toBe(54.38);
    expect(monthlyOf(pol('1', amounts))).toBe(54.38); // no Form Code
  });
  it('uses the printed amount, not the annual amount divided by 12', () => {
    expect(monthlyOf(pol('1', { ...draft, SpecialBilling: '9.25', MonthlyBilling: '9.72', AnnualBilling: '108.00' }))).toBe(9.25);
  });
  it('falls back to Monthly Billing when Special Billing is blank or zero', () => {
    for (const SpecialBilling of ['', '0.00']) expect(monthlyOf(pol('1', { ...draft, ...amounts, SpecialBilling }))).toBe(54.38);
    expect(monthlyOf(pol('1', { ...draft, MonthlyBilling: '54.38' }))).toBe(54.38);
  });
  it('keeps a semi-annual draft as a monthly amount', () => {
    expect(monthlyOf(pol('1', { ...draft, ...amounts, BillingMode: 'Semi-Annual', SemBilling: '302.07' }))).toBe(50.35);
  });
  it('is nothing on a paid-up policy', () => {
    expect(monthlyOf(pol('1', { ...draft, ...amounts, StatusCode: 'Reduced paid-up' }))).toBe(0);
  });
  it('carries into the inbox, the client card, the list line and the AI brief', () => {
    const c = { first: 'Ann', state: 'FL', notes: '', city: '', pos: { policies: [pol('1', { ...draft, ...amounts }), pol('2', { ...billed, SpecialBilling: '14.68', MonthlyBilling: '15.85' })] } } as unknown as Contact;
    expect(houseFacts(c, 0).monthly).toBeCloseTo(66.2, 2);
    expect(insuredBriefs(c, 0)[0].monthly).toBeCloseTo(66.2, 2);
    expect(policyLine(c.pos!.policies[0])).toContain('$50.35/mo');
    const facts = policyFacts(c, 0);
    expect(facts).toContain('premium 50.35/mo by bank draft');
    expect(facts).toContain('monthly 15.85,');
    expect(facts).not.toContain('54.38');
  });
  it('leaves the list line and the AI brief as they were without a drafted amount', () => {
    const facts = (p: PosPolicy) => policyFacts({ first: 'Ann', state: 'FL', notes: '', city: '', pos: { policies: [p] } } as unknown as Contact, 0);
    const blank = pol('1', { ...billed, SpecialBilling: '50.35', AnnualBilling: '120' }), zero = pol('1', { ...billed, MonthlyBilling: '0.00', AnnualBilling: '120' });
    expect(policyLine(blank)).not.toContain('/mo'); expect(facts(blank)).toContain('monthly , annual 120');
    expect(policyLine(zero)).toContain('$0.00/mo'); expect(facts(zero)).toContain('monthly 0.00, annual 120');
    expect(monthlyOf(blank)).toBe(10); // totals keep the annual fallback
    const paid = pol('1', { ...draft, ...amounts, StatusCode: 'Reduced paid-up' });
    expect(policyLine(paid)).toContain('$54.38/mo'); expect(facts(paid)).toContain('monthly 54.38');
    const noDraft = pol('1', { ...draft, ...amounts, SpecialBilling: '0.00' });
    expect(policyLine(noDraft)).toContain('$54.38/mo'); expect(facts(noDraft)).toContain('monthly 54.38');
  });
});
