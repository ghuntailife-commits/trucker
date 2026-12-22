import { describe, it, expect } from 'vitest';
import { posBriefKey, parsePosBrief, policyCodes, policyFacts } from '../src/pos/brief';

const pol = (o: Record<string, unknown>) => ({ policyNumber: '1', name: 'TESTER, ANNA', first: 'ANNA', last: 'TESTER', age: '50', gender: 'Female', owners: '', dob: '01/02/76',
  address: '1 FAKE ST NOWHERE FL 00000', street: '1 FAKE ST', city: 'NOWHERE', state: 'FL', zip: '00000', home: '5550001111', mobile: '', email: 'ANNA@EXAMPLE.COM', fix: [],
  owner: '', payer: '', beneficiary: 'BOB TESTER', spouseName: '', spouseDob: '', spouseGender: '', language: '',
  fields: { Stage: 'Active', StatusCode: 'Normal premium-paying policy', IssueDate: '08/12/94', MonthlyBilling: '15.85' },
  plans: [{ plan: 'XWLPF', coverage: 17810, annPrem: 119.86, cease: '08/76', age: '18' }, { plan: 'ADB', coverage: 50000, annPrem: 50, cease: '08/47', age: '40' }],
  comments: 'RATED 1- PERM TABL POL MD 11/20/2025 LOAN= 880.83', requirements: 'AP1GO', alerts: [], importedAt: 0, ...o });

describe('POS AI brief (made-up policy)', () => {
  const c = { id: 'c1', first: 'Anna', last: 'Tester', state: 'FL', pos: { policies: [pol({})] } } as never;
  it('sends policy facts without address, email, phone or date of birth', () => {
    const f = policyFacts(c, new Date('2026-12-21').getTime());
    expect(f).toContain('XWLPF'); expect(f).toContain('RATED 1');
    for (const bad of ['FAKE ST', 'EXAMPLE.COM', '5550001111', '01/02/76', '00000']) expect(f).not.toContain(bad);
  });
  it('finds the codes to decode', () => {
    const k = policyCodes(c);
    for (const x of ['XWLPF', 'ADB', 'RATED 1', 'PERM TABL', 'POL MD', 'AP1GO', 'LOAN']) expect(k).toContain(x);
  });
  it('reads the sections', () => {
    const b = parsePosBrief('CODES\n- RATED 1 — table 1 rating [2]\n- AP1GO: application received [4]\nSNAPSHOT\n- Anna, 50, client 32 yrs\nOPPORTUNITIES\n- ADB match\nPLAN\n1. Reach Anna\n2. Ask for referrals\nWATCH OUT\n- Loan on the policy');
    expect(b.codes).toEqual([{ code: 'RATED 1', meaning: 'table 1 rating [2]' }, { code: 'AP1GO', meaning: 'application received [4]' }]);
    expect(b.plan).toEqual(['Reach Anna', 'Ask for referrals']);
    expect(b.snapshot.length + b.opportunities.length + b.watch.length).toBe(3);
  });
});

it('keeps declines separate from lapses in the brief and refreshes stale status summaries',()=>{
  const household=(status:string)=>({id:'demo',first:'Anna',pos:{policies:[
    pol({fields:{Stage:'Lapsed',StatusCode:status,MonthlyBilling:'99.99'}}),
    pol({policyNumber:'2',fields:{Stage:'Lapsed',StatusCode:'Lapsed'}}),
  ]}} as never);
  const declined=household('Declined');
  expect(policyFacts(declined)).toContain('premium $0.00/mo; 0 active, 0 pending, 1 lapsed, 1 previously declined');
  expect(posBriefKey(declined)).not.toEqual(posBriefKey(household('Lapsed')));
});
