import { describe, it, expect } from 'vitest';
import { parsePolicies, parsePolicy, planPosImport, posImportChanges, splitAddress, isPos } from '../src/pos/policy';
import type { Contact } from '../src/rules/types';

// Made-up policyholders only (never a real policy in the repo). Laid out like an Impact policy page.
const PAGE_A = `SAMPLE, JANE  50  Female                                   Owner(s):
                                                            SAMPLE, JANE
Insured                                                     Payer:
SAMPLE JANE                                                 Owner: SAMPLE JANE
123 US HIGHWAY 41 S JASPER FL 32052

   Dob: 01/02/76     Home:   3865550101                     Beneficiary: JOHN SAMPLE
   Age: 50           Mobile: DO NOT CALL                    Spouse Dob:
Gender: F            Email:  JANE.SAMPLE@EXAMPLE.COM        Spouse Gender:
                                                            Spouse Name:
                                                            Language:

  SpecialBilling  14.68        PolicyNumber  9990001        Plan   Coverage  AnnPrem  Cease  Age
  MonthlyBilling  15.85        StatusCode  Normal premium-paying policy   XWLPF  17810.00  119.86  08/76  18
      QtrBilling  44.03        AffiliationName                WP     17810.00  6.23    08/37  27
      SemBilling  88.06        IssueDate  08/12/94            ADB    50000.00  50.00   08/47  40
   AnnualBilling  176.11       Paidto  01/12/27
      DafBalance  0.00         AgentNumber  12345
      UlfBalance               Susp  0
       DafBilled  0.00         Entry  FC
       UlfBilled               CompanyCode  A
       LoanValue  2062.80      Stage  Active
    ActivityDate  12/14/26     CWA
        FormCode  Bank Draft   UW
     BillingMode  Monthly      AgentName  Not Available
          DueDay  15           BillControlNumber  7 9990001

  Comments:     LOAN= 880.83
  Requirements:

This household has additional policies routing to a different SGA office.
`;

// The same kind of page copied from a browser table: one cell per line or tab-separated.
const PAGE_B = `DOE, ROBERT 61 Male
Owner(s):
DOE, ROBERT
Insured
DOE ROBERT
77 MAPLE LN APT 4 LAKE CITY FL 32025
Payer:
Owner:\tDOE ROBERT
Dob:\t05/06/65\tHome:\t(386) 555-0199
Age:\t61\tMobile:\t386-555-0142
Gender:\tM\tEmail:
Beneficiary:\tMARY DOE
Spouse Name:\tDOE, MARY
SpecialBilling\t20.00\tPolicyNumber\t9990002
MonthlyBilling\t21.50\tStatusCode\tNormal premium-paying policy
Stage\tActive
Plan\tCoverage\tAnnPrem\tCease\tAge
XWL\t10000.00\t200.00\t05/90\t25
Comments:
`;

describe('POS policy reader', () => {
  it('reads a laid-out policy page', () => {
    const [p] = parsePolicies(PAGE_A, 1);
    expect(p.policyNumber).toBe('9990001');
    expect([p.first, p.last, p.age, p.gender]).toEqual(['Jane', 'Sample', '50', 'Female']);
    expect(p.dob).toBe('01/02/76');
    expect(p.home).toBe('3865550101');
    expect(p.mobile).toBe('');
    expect(p.dnc).toEqual(['mobile']);
    expect(p.email).toBe('jane.sample@example.com');
    expect(p.beneficiary).toBe('JOHN SAMPLE');
    expect(p.owner).toBe('SAMPLE JANE');
    expect(p.spouseName).toBe('');
    expect([p.street, p.city, p.state, p.zip]).toEqual(['123 US HIGHWAY 41 S', 'JASPER', 'FL', '32052']);
    expect(p.fields.StatusCode).toBe('Normal premium-paying policy');
    expect(p.fields.MonthlyBilling).toBe('15.85');
    expect(p.fields.LoanValue).toBe('2062.80');
    expect(p.fields.FormCode).toBe('Bank Draft');
    expect(p.fields.AgentName).toBe('Not Available');
    expect(p.fields.BillControlNumber).toBe('7 9990001');
    expect(p.fields.Stage).toBe('Active');
    expect(p.fields.UW).toBe('');
    expect(p.plans).toEqual([
      { plan: 'XWLPF', coverage: 17810, annPrem: 119.86, cease: '08/76', age: '18' },
      { plan: 'WP', coverage: 17810, annPrem: 6.23, cease: '08/37', age: '27' },
      { plan: 'ADB', coverage: 50000, annPrem: 50, cease: '08/47', age: '40' }]);
    expect(p.comments).toBe('LOAN= 880.83');
    expect(p.alerts[0]).toMatch(/additional policies/);
  });

  it('reads a cell-per-line copy and splits several policies', () => {
    const ps = parsePolicies(PAGE_A + '\n' + PAGE_B, 1);
    expect(ps.map(p => p.policyNumber)).toEqual(['9990001', '9990002']);
    const p = ps[1];
    expect([p.first, p.last, p.gender]).toEqual(['Robert', 'Doe', 'Male']);
    expect(p.home).toBe('3865550199');
    expect(p.mobile).toBe('3865550142');
    expect(p.dnc).toEqual([]);
    expect([p.city, p.state, p.zip]).toEqual(['LAKE CITY', 'FL', '32025']);
    expect(p.spouseName).toBe('DOE, MARY');
    expect(p.plans).toHaveLength(1);
  });

  it('splits addresses', () => {
    expect(splitAddress('9 OAK ST SPRING HILL FL 34606').city).toBe('SPRING HILL');
    expect(splitAddress('PO BOX 12 MACON GA 31201-1234')).toEqual({ street: 'PO BOX 12', city: 'MACON', state: 'GA', zip: '31201' });
  });

  it('returns null for text with no policy', () => {
    expect(parsePolicy('hello there', 1)).toBeNull();
  });
});

describe('POS import plan', () => {
  let n = 0;
  const nextId = () => `pos-${++n}`;
  it('makes contacts on the POS list, skipping DO NOT CALL numbers, and joins households', () => {
    const ps = parsePolicies(PAGE_A + PAGE_B, 1000);
    const second = { ...ps[0], policyNumber: '9990003', plans: [] };   // another policy, same person
    const plan = planPosImport([...ps, second], [], { now: 1000, nextId });
    expect(plan.map(l => l.action)).toEqual(['new', 'new', 'add']);
    const { added, changed } = posImportChanges(plan);
    expect(changed).toHaveLength(0);
    expect(added).toHaveLength(2);
    const jane = added[0];
    expect(isPos(jane)).toBe(true);
    expect(jane.phone).toBe('3865550101');
    expect(jane.backup).toBe('');
    expect(jane.notes).toMatch(/Mobile: DO NOT CALL/);
    expect(jane.pos!.policies.map(p => p.policyNumber)).toEqual(['9990001', '9990003']);
    expect(jane.zone).toBe('ET');
    const bob = added[1];
    expect([bob.phone, bob.backup]).toEqual(['3865550199', '3865550142']);
    expect(bob.spouse).toEqual({ first: 'Mary', last: 'Doe', phone: '' });
  });

  it('refreshes a policy already here and keeps calls and notes', () => {
    const [p] = parsePolicies(PAGE_A, 1);
    const [first] = posImportChanges(planPosImport([p], [], { now: 1, nextId })).added;
    const worked: Contact = { ...first, dials: 3, notes: first.notes + ' | talked to her' };
    const again = parsePolicies(PAGE_A.replace('Paidto  01/12/27', 'Paidto  02/12/27'), 2);
    const plan = planPosImport(again, [worked], { now: 2, nextId });
    expect(plan[0].action).toBe('update');
    const { added, changed } = posImportChanges(plan);
    expect(added).toHaveLength(0);
    expect(changed[0].dials).toBe(3);
    expect(changed[0].notes).toMatch(/talked to her/);
    expect(changed[0].pos!.policies[0].fields.Paidto).toBe('02/12/27');
  });
});

describe('POS stays with the agent', () => {
  it('never rests back to the library', async () => {
    const { restWhy } = await import('../src/library/resting');
    const [p] = parsePolicies(PAGE_A, 1);
    const c = { ...posImportChanges(planPosImport([p], [], { now: 1, nextId: () => 'x' })).added[0], dials: 30, lastDialed: 1 };
    expect(restWhy(c, 10 ** 13)).toBeNull();
  });
});
