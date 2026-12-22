import { describe, it, expect } from 'vitest';
import { parsePolicies, parsePolicy, planPosImport, posImportChanges, splitAddress, isPos, splitNames, peopleOf, needsFixing, markNumber, startNumber, posAfterPress, setNumber, addNumber, callable } from '../src/pos/policy';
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
    expect(p.fix).toEqual([{ which: 'mobile', text: 'DO NOT CALL' }]);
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
    expect(p.fix).toEqual([]);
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

// Impact Mobile's detail page, copied as text (made-up people): one value per line, then the household's other policies.
const MOBILE = `keyboard_arrow_left INBOX
1 / 12
DOE, ANN edit
Owner:DOE, ANN
Mobile: DO NOT CALL
Home: (904) 555-0111
Policy Details
DOE, ANN 50 Female

Owner(s):
DOE, ANN

Insured
DOE ANN
12 OAK ST JASPER FL 32052

Dob: 03/21/76
Age: 50
Gender: F
Home: 9045550111
Mobile: DO NOT CALL
Email: ANN@EXAMPLE.COM
Payer:
Owner: DOE ANN

Beneficiary: CARL DOE
SpecialBilling 14.68
MonthlyBilling 15.85
PolicyNumber 8880001
Paidto 01/12/27
Stage Active
Plan Coverage AnnPrem Cease Age
XWLPF 17810.00 119.86 08/76 18
Comments: LOAN= 880.83
Requirements:

This household has additional policies routing to a different SGA office.

Associated Household Policies
Insured
DOE ANN
12 OAK ST JASPER FL 32052

Dob: 03/21/76
Home: 9045550111
Mobile: 9045550122
Beneficiary: CARL/TINA DOE 50%
MonthlyBilling 54.38
PolicyNumber 8880002
AgentName SAM SMITH
Plan Cov. AnnPrem Cease Age
WLR4FS 11000.00 541.64 11/96 49
ADB 50000.00 62.50 11/46 50
Comments: POL MD 12/16/2025
Requirements: AP1

Type POS
Group POS
AssignDate 12/21/2026`;

describe('Impact Mobile page', () => {
  it('reads the main policy and its associated household policies', () => {
    const ps = parsePolicies(MOBILE, 1);
    expect(ps.map(p => p.policyNumber)).toEqual(['8880001', '8880002']);
    expect(ps[1].assocOf).toBe('8880001');
    expect(ps[1].plans.map(x => x.plan)).toEqual(['WLR4FS', 'ADB']);
    expect(ps[0].fix).toEqual([{ which: 'mobile', text: 'DO NOT CALL' }]);
    expect(ps[1].fields.AgentName).toBe('SAM SMITH');
    expect(splitNames('CARL/TINA DOE 50%')).toEqual(['CARL DOE', 'TINA DOE']);
  });
  it('makes one household with everyone and every number', () => {
    const plan = planPosImport(parsePolicies(MOBILE, 1), [], { now: 1, nextId: () => 'h1' });
    expect(plan.map(l => l.action)).toEqual(['new', 'new']);
    const { added } = posImportChanges(plan);
    expect(added).toHaveLength(1);
    const c = added[0];
    expect(c.pos!.policies).toHaveLength(2);
    const ppl = peopleOf(c);
    expect(ppl.map(p => p.name)).toEqual(['Ann Doe', 'Carl Doe', 'Tina Doe']);
    expect(ppl[0].numbers.map(n => [n.label, n.num, n.formText ?? ''])).toEqual([['Home', '9045550111', ''], ['Mobile', '', 'DO NOT CALL'], ['Mobile', '9045550122', '']]);
    expect([c.phone, c.backup]).toEqual(['9045550111', '9045550122']);
  });
});

describe('POS import plan', () => {
  let n = 0;
  const nextId = () => `pos-${++n}`;
  it('makes households on the POS list and joins policies for the same household', () => {
    const ps = parsePolicies(PAGE_A + PAGE_B, 1000);
    const second = { ...ps[0], policyNumber: '9990003', plans: [] };   // another policy, same person
    const plan = planPosImport([...ps, second], [], { now: 1000, nextId });
    expect(plan.map(l => l.action)).toEqual(['new', 'new', 'new']);
    const { added, changed } = posImportChanges(plan);
    expect(changed).toHaveLength(0);
    expect(added).toHaveLength(2);
    const jane = added[0];
    expect(isPos(jane)).toBe(true);
    expect(jane.phone).toBe('3865550101');
    expect(jane.backup).toBe('');
    expect(jane.notes).toMatch(/Mobile needs a number/);
    expect(jane.pos!.policies.map(p => p.policyNumber)).toEqual(['9990001', '9990003']);
    expect(needsFixing(jane)).toBe(1);
    expect(jane.zone).toBe('ET');
    const bob = added[1];
    expect([bob.phone, bob.backup]).toEqual(['3865550199', '3865550142']);
    expect(bob.spouse).toEqual({ first: 'Mary', last: 'Doe', phone: '' });
  });

  it('refreshes a policy already here and keeps calls, notes and number results', () => {
    const [p] = parsePolicies(PAGE_A, 1);
    const [first] = posImportChanges(planPosImport([p], [], { now: 1, nextId })).added;
    const home = peopleOf(first)[0].numbers[0];
    const worked: Contact = { ...markNumber(first, home.id, 'noanswer', 5), dials: 3, notes: first.notes + ' | talked to her' };
    const again = parsePolicies(PAGE_A.replace('Paidto  01/12/27', 'Paidto  02/12/27'), 2);
    const plan = planPosImport(again, [worked], { now: 2, nextId });
    expect(plan[0].action).toBe('update');
    const { added, changed } = posImportChanges(plan);
    expect(added).toHaveLength(0);
    expect(changed[0].dials).toBe(3);
    expect(changed[0].notes).toMatch(/talked to her/);
    expect(changed[0].pos!.policies[0].fields.Paidto).toBe('02/12/27');
    expect(peopleOf(changed[0])[0].numbers[0].last?.result).toBe('noanswer');
  });
});

describe('POS numbers', () => {
  const base = () => posImportChanges(planPosImport(parsePolicies(MOBILE, 1), [], { now: 1, nextId: () => 'h' })).added[0];
  it('a result marks the number called and the next number moves up', () => {
    const c = base();
    const [home, , mobile2] = peopleOf(c)[0].numbers;
    const on = startNumber(c, home.id);
    expect(on.phone).toBe(home.num);
    const after = posAfterPress(on, { ...on, dials: 1 }, 'noanswer', 10);
    expect(peopleOf(after)[0].numbers[0].last).toEqual({ at: 10, result: 'noanswer' });
    expect(after.phone).toBe(mobile2.num);   // never tried goes first
  });
  it('wrong number drops only that number; the household keeps its tag', () => {
    const b = base(), c = startNumber(b, peopleOf(b)[0].numbers[0].id);
    const after = posAfterPress(c, { ...c, tag: 'BAD NUMBER x', status: 'Bad' }, 'bad', 10);
    expect(after.tag).toBe('');
    expect(after.phone).toBe('9045550122');
    expect(after.backup).toBe('');
  });
  it('a DO NOT CALL slot can be filled in', () => {
    const c = base();
    const slot = peopleOf(c)[0].numbers[1];
    const fixed = setNumber(c, slot.id, { num: '(904) 555-0133' });
    expect(needsFixing(fixed)).toBe(0);
    expect(callable(fixed).map(x => x.n.num)).toContain('9045550133');
    const added = addNumber(fixed, peopleOf(c)[1].id, '904-555-0144', 'Mobile');
    expect(callable(added)).toHaveLength(4);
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

describe('POS household joining', () => {
  it('an associated policy at another address with no shared phone or name stays its own household', () => {
    const ps = parsePolicies(MOBILE, 1);
    const stray = { ...ps[1], policyNumber: '7770001', name: 'ROE TOM', first: 'Tom', last: 'Roe', street: '9 ELM ST', zip: '32000', home: '9045550999', mobile: '' };
    const { added } = posImportChanges(planPosImport([ps[0], stray], [], { now: 1, nextId: (i: number) => `h${i}` }));
    expect(added).toHaveLength(2);
  });
});

// Made-up household shaped like real Impact Mobile pages seen on 12/22: a two-word rider ("TERM ILL"), an associated
// insured with no banner, "Not Available" in a phone field, owner/payer written LAST FIRST, and a "Policy Pending data"
// repeat of a policy number.
const MOBILE_2 = `Policy Details
DOE, ANN 39 Female
ROE, KIM 20 Female
Insured
DOE ANN
5 ELM ST RIVERVIEW FL 33579
Home: 8135550101
Mobile: Not Available
Payer:
Owner:
Beneficiary: SAM DOE
PolicyNumber 7770001
Stage Active
Plan Coverage AnnPrem Cease Age
WLEX4FN 75001.00 717.76 10/19 26
TERM ILL 75001.00 0.00 10/19 26
Comments:
Requirements:
Associated Household Policies
Insured
ROE KIM
5 ELM ST RIVERVIEW FL 33579
Home: 8135550101
Mobile:
Payer: DOE ANN
Owner: DOE ANN
Beneficiary: ANN DOE
PolicyNumber 7770002
StatusCode Declined
Plan Cov. AnnPrem Cease Age
NWLPFS 25021.00 103.84 10/26 6
Comments:
Requirements:
Policy Pending data
Insured
ROE KIM
5 ELM ST RIVERVIEW FL 33579
Home: 8135550101
PolicyNumber 7770002
StatusCode Submitted
Plan Coverage AnnPrem Cease Age
NWLPFS 25021.00 103.84 10/26 6
Type POS`;

describe('Impact Mobile page details (12/22 pilot)', () => {
  it('reads two-word riders, LAST FIRST names, Not Available phones and skips the pending repeat', () => {
    const ps = parsePolicies(MOBILE_2, 1);
    expect(ps.map(p => p.policyNumber)).toEqual(['7770001', '7770002']);
    expect(ps[0].plans.map(p => p.plan)).toEqual(['WLEX4FN', 'TERM ILL']);
    expect(ps[0].fix).toEqual([]);
    expect(ps[1].fields.StatusCode).toBe('Declined');
    expect(ps[1].first).toBe('Kim');
    const c = { id: 'x', pos: { policies: ps } } as unknown as Contact;
    const people = peopleOf(c).map(p => [p.name, p.roles.join('+'), p.numbers.map(n => n.num).join(',')]);
    expect(people).toEqual([
      ['Ann Doe', 'Insured+Owner+Payer+Beneficiary', '8135550101'],
      ['Kim Roe', 'Insured', ''],
      ['Sam Doe', 'Beneficiary', ''],
    ]);
  });
});

describe('POS households saved by the first version', () => {
  it('policies with dnc instead of fix still open (12/22 crash)', () => {
    const [p] = parsePolicies(MOBILE_2, 1);
    const old = { ...p, dnc: ['mobile'] } as Record<string, unknown>;
    delete old.fix;
    const c = { id: 'x', pos: { policies: [old] } } as unknown as Contact;
    expect(peopleOf(c)[0].numbers.map(n => n.num || n.formText)).toEqual(['8135550101', 'DO NOT CALL']);
  });
});
