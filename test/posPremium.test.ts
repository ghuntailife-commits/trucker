// A bank draft client pays Impact's Special Billing (agency owner, 2026-12-29). Made-up policies.
import { describe, expect, it } from 'vitest';
import { houseFacts, insuredBriefs, monthlyOf, parsePolicies, planPosImport, policyLine, type PosPolicy } from '../src/pos/policy';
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
  it.each(['-12.50', '-$12.50', '$-12.50', '($12.50)', '(12.50)', '12.50-', '\u221212.50', '12.50 CR', '$12.50 credit', 'n/a'])('a credit never becomes a charge: %s', credit => {
    const p = pol('1', { ...draft, ...amounts, SpecialBilling: credit }), c = { first: 'Ann', state: 'FL', notes: '', city: '', pos: { policies: [p, pol('2', { ...billed, MonthlyBilling: '15.85' })] } } as unknown as Contact;
    expect(monthlyOf(p)).toBe(54.38); expect(policyLine(p)).toContain('$54.38/mo');
    expect(houseFacts(c, 0).monthly).toBeCloseTo(70.23, 2); expect(insuredBriefs(c, 0)[0].monthly).toBeCloseTo(70.23, 2);
    const facts = policyFacts(c, 0); expect(facts).toContain('monthly 54.38,'); expect(facts).not.toContain('bank draft,'); expect(facts).not.toContain('12.50');
    expect(monthlyOf(pol('1', { ...draft, SpecialBilling: credit, AnnualBilling: '120' }))).toBe(10);   // no Monthly Billing: the annual fallback
    expect(monthlyOf(pol('1', { ...billed, ...amounts, SpecialBilling: credit }))).toBe(54.38);
    expect(monthlyOf(pol('1', { ...draft, ...amounts, SpecialBilling: credit, StatusCode: 'Reduced paid-up' }))).toBe(0);
  });
  it('reads a drafted amount however it is printed', () => {
    for (const [v, n] of [['$50.35', 50.35], [' $ 50.35 ', 50.35], ['1,250.35', 1250.35], ['50', 50], ['.75', 0.75]] as const) expect(monthlyOf(pol('1', { ...draft, ...amounts, SpecialBilling: v }))).toBe(n);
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
  // Each made-up page goes through a real import, then everywhere the premium shows. `line` is the import preview's amount.
  it.each([
    ['bank draft', 'Bank Draft', '50.35', '54.38', 'Normal premium-paying policy', 50.35, '$50.35/mo', 'premium 50.35/mo by bank draft'],
    ['bank draft, Special Billing blank', 'Bank Draft', '', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['bank draft, Special Billing zero', 'Bank Draft', '0.00', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['bank draft, a credit', 'Bank Draft', '-12.50', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['bank draft, a credit with $', 'Bank Draft', '-$12.50', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['bank draft, a credit in brackets', 'Bank Draft', '($12.50)', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['direct bill', 'Direct Bill by Mail', '50.35', '54.38', 'Normal premium-paying policy', 54.38, '$54.38/mo', 'monthly 54.38,'],
    ['direct bill, Monthly Billing blank', 'Direct Bill by Mail', '50.35', '', 'Normal premium-paying policy', 10, null, 'monthly , annual 120.00'],
    ['direct bill, Monthly Billing zero', 'Direct Bill by Mail', '50.35', '0.00', 'Normal premium-paying policy', 10, '$0.00/mo', 'monthly 0.00, annual 120.00'],
    ['paid up on bank draft', 'Bank Draft', '50.35', '54.38', 'Reduced paid-up', 0, '$54.38/mo', 'monthly 54.38,'],
    ['paid up on direct bill', 'Direct Bill by Mail', '50.35', '54.38', 'Reduced paid-up', 0, '$54.38/mo', 'monthly 54.38,'],
  ] as const)('%s, on every screen', (_name, form, special, monthly, status, total, line, brief) => {
    const text = `Insured\nDOE ANN\n12 OAK ST JASPER FL 32052\nMobile: 9045550122\nSpecialBilling ${special}\nMonthlyBilling ${monthly}\nAnnualBilling 120.00\nFormCode ${form}\nBillingMode Monthly\nPolicyNumber 8880001\nStatusCode ${status}\nStage Active\nPlan Coverage AnnPrem Cease Age\nXWLPF 10000.00 120.00 08/76 18\nComments: none\nRequirements:`;
    const parsed = parsePolicies(text, 1), preview = planPosImport(parsed, [], { now: 1, nextId: () => 'h1' });
    const p = parsed[0], c = { first: 'Ann', state: 'FL', notes: '', city: '', pos: { policies: [p] } } as unknown as Contact;
    expect(parsed).toHaveLength(1); expect(JSON.stringify(preview)).toContain('8880001');
    expect(houseFacts(c, 1).monthly).toBeCloseTo(total, 2);            // inbox
    expect(insuredBriefs(c, 1)[0].monthly).toBeCloseTo(total, 2);      // header and household
    if (line) expect(policyLine(p)).toContain(line); else expect(policyLine(p)).not.toContain('/mo'); // import preview and list
    expect(policyFacts(c, 1)).toContain(brief);                        // AI brief
    expect([p.fields.SpecialBilling ?? '', p.fields.MonthlyBilling ?? '']).toEqual([special, monthly]); // Impact's own grid
  });
});
