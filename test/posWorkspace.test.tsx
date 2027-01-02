import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {reviewItems,PolicyFlags,sections} from '../app/ui/posWorkspace';
import {proposedCoverage,planToVerify,coverageKind,ownerPayerOf,unclassifiedPlans,insuredBriefs,lifeTotal,lifeOnPolicy,policiesFor,policyHistory,type PosPolicy} from '../src/pos/policy';
import type {Contact} from '../src/rules/types';
function record(name:string,stage='Active'){
  return {name,fields:{Stage:stage},beneficiary:'Parker Lane',requirements:'',alerts:[],plans:[],owner:'',payer:'',owners:''} as unknown as PosPolicy;
}
const all=[record('HAYES, DANIEL'),record('HAYES, MORGAN'),record('HAYES, DANIEL','Lapsed')];
it('matches displayed insured names to the original records, including inactive ones',()=>{
  const brief=insuredBriefs({pos:{policies:all}} as Contact,Date.now());
  expect(policiesFor(all,brief[0].name)).toEqual([all[0],all[2]]);
  expect(policiesFor(all,brief[1].name)).toEqual([all[1]]);
});
it('retains original household order and handles empty households',()=>{
 expect(policiesFor(all,'')).toBe(all);expect(reviewItems([])).toEqual([]);
});
it('keeps policy flags tied to one record',()=>{
 const p={...all[0],beneficiary:'',requirements:'Verify',alerts:['Verify']};
 expect(reviewItems([...all,p])).toEqual([{p:all[2],flags:['Lapsed']},{p,flags:['No beneficiary shown on file','Verify']}]);
});
it('keeps pending separate from active and does not make flags for clean records',()=>{
 expect(reviewItems([record('LEE, J','Pending'),all[0]]).map(x=>x.flags)).toEqual([['Pending']]);
});
it('shows a decline only on the affected card even when Impact files it as lapsed',()=>{
 const p=record('HAYES, CASEY','Lapsed');
 Object.assign(p.fields,{StatusCode:'Declined',IssueDate:'01/01/18',MonthlyBilling:'94'});
 const policies=[...all,p],now=Date.now();
 const brief=insuredBriefs({pos:{policies}} as Contact,now);
 const history=brief.map(b=>policyHistory(policiesFor(policies,b.name),now));
 expect(history.map(h=>h.declines.length)).toEqual([0,0,1]);
 expect(history[2]).toMatchObject({lapsed:0,since:null});
 expect(brief[2]).toMatchObject({active:0,monthly:0,wl:0});
 expect(reviewItems([p])[0].flags).toContain('Declined');
 const active=record('HAYES, CASEY');
 active.fields.IssueDate='05/01/22';
 expect(policyHistory([active,p],now).since).toEqual(policyHistory([active],now).since);
 expect(policyHistory(policies,now).lapsed).toBe(1);
});
it('shows one total per insured across issue years, keeping accidental coverage separate',()=>{
 const policy=(name:string,year:string,plan:string,coverage:number,monthly:string,status='Active')=>{
   const p=record(name,status);
   Object.assign(p.fields,{IssueDate:'01/02/'+year,MonthlyBilling:monthly});
   p.plans=[{plan,coverage,age:'',cease:'',annPrem:0}];
   return p;
 };
 const primary=policy('LEE, ALEX','19','WLR3MN',75000,'85.50');
 primary.plans.push({plan:'ADB',coverage:25000,age:'',cease:'',annPrem:0});
 const all=[primary,policy('LEE, ALEX','25','TERM20',100000,'32.25'),
   policy('LEE, ALEX','17','TERM20',50000,'19','Lapsed'),
   policy('LEE, ALEX','24','TERM20',50000,'25','Pending'),
   policy('LEE, JAMIE','21','TERM20',90000,'38')];
 const [a,b]=insuredBriefs({pos:{policies:all}} as Contact,Date.now());
 expect(lifeTotal(a)).toBe(175000);
 expect(a).toMatchObject({monthly:117.75,active:2,acc:25000});
 expect(lifeTotal(b)).toBe(90000);
 expect(policyHistory(policiesFor(all,a.name),Date.now()).inForce.map(lifeOnPolicy)).toEqual([75000,100000]);
});

it('ends navigation at Referrals and shows only extra flags beside a policy status',()=>{
  expect(sections).toEqual(['Overview','Policies','Brief','AI','Household','Notes','Referrals']);
  const render=(policy:PosPolicy)=>renderToStaticMarkup(createElement(PolicyFlags,{policy}));
  expect(render(all[0])).toBe('');
  expect(render(all[2])).toBe('');
  const html=render({...all[2],policyNumber:'F123',beneficiary:' ',requirements:'Verify',alerts:['Verify','Check record']});
  expect(html).toContain('Policy flags for #F123');
  expect(html).toContain('No beneficiary shown on file');
  expect(html.match(/Verify/g)).toHaveLength(1);
  expect(html).toContain('Check record');
  expect(html).not.toContain('Lapsed');
});

it('uses the main banner only when the policy owner is absent and never infers a payer',()=>{
 const p:PosPolicy={...record('LANE, AVERY'),owners:'LANE, MORGAN'};
 const c={pos:{policies:[p]}} as Contact;
 expect(insuredBriefs(c,1)[0]).toMatchObject({owners:['Morgan Lane'],payers:[]});
 expect(ownerPayerOf(c,'Morgan Lane','recorded')).toEqual({owner:1,payer:0});
 p.owner='LANE CASEY';
 expect(insuredBriefs(c,1)[0].owners).toEqual(['Casey Lane']);
 p.owner='';p.assocOf='123';
 // no recorded owner: nothing is shown as the owner (the insured is only assumed for call order)
 expect(insuredBriefs(c,1)[0].owners).toEqual([]);
});
it('keeps unconfirmed codes and accidental base benefits out of life totals',()=>{
 const policies=['WLEX4FN','TERM20','ADB','STRC10FN','UNVERIFIED','WP'].map(plan=>({
   ...record('LANE, AVERY'),plans:[{plan,coverage:10000,age:'',cease:'',annPrem:0}]
 }));
 const [brief]=insuredBriefs({pos:{policies}} as Contact,1);
 expect(brief).toMatchObject({wl:10000,term:20000,acc:10000});
 expect(lifeTotal(brief)).toBe(30000);
 expect(unclassifiedPlans(policies)).toEqual(['UNVERIFIED']);

 expect(coverageKind('NWLPFS')).toBe('wl');
});

it('recognizes documented L and R whole life variants without classifying unknown prefixes',()=>{
  for(const plan of ['LWLRFN','LWLRMN','LWLRFS','RWLRFS'])expect(coverageKind(plan)).toBe('wl');
  expect(coverageKind('ZWLRFS')).toBeNull();

});

it('counts STRC10FN as 10-year renewable and convertible term only while in force',()=>{
 const policies:PosPolicy[]=['Active','Pending','Lapsed','Withdrawn','Declined'].map((stage,i)=>({
   ...record('LANE, AVERY',stage),policyNumber:String(i),fields:{Stage:stage,StatusCode:stage},
   plans:[{plan:'STRC10FN',coverage:50000,age:'',cease:'',annPrem:0}]
 }));
 const [brief]=insuredBriefs({pos:{policies}} as Contact,1);
 expect(coverageKind(' strc10fn ')).toBe('term');
 expect(coverageKind('STRC99ZZ')).toBeNull();
 expect(brief).toMatchObject({term:50000,wl:0,acc:0});
 expect(lifeTotal(brief)).toBe(50000);
 expect(unclassifiedPlans(policies)).toEqual([]);
});

import ail from '../src/pos/ailIndex.json';
it('uses exact AIL proposals without enabling the unreviewed classification switch',()=>{
  expect(ail.approved.filter(code=>ail.senior.includes(code))).toEqual(["SRGWLFN","SRGWLFS","SRGWLMN","SRGWLMS","SRGWLUN","SRGWLUS","SRWLFN","SRWLFNWA","SRWLFS","SRWLFSWA","SRWLMN","SRWLMNWA","SRWLMS","SRWLMSWA"]);
  expect(planToVerify('TRC10FN')).toContain('term, pending approval');
  for(const code of ['TRC10FN','LTLRMN','TC20FN','TSR10MN','RTC65MN']){
    expect(proposedCoverage(code)).toBe('term');
    expect(coverageKind(code)).toBeNull();
  }
  expect(ail.approved).toHaveLength(28);
  for(const code of ail.senior){
    expect(proposedCoverage(code)).toBe('wl');
    expect(coverageKind(code)).toBe('wl');
  }
  for(const code of ['SRWLZZ','SRGWLZZ','TRC10ZZ'])expect(coverageKind(code)).toBeNull();
  expect(ail.term).toHaveLength(290);
  expect(ail.senior).toHaveLength(14);
});
it('sends B2000 to Review codes until it is confirmed',()=>{
  const p={plans:[{plan:'B2000'},{plan:'ADB'}]} as PosPolicy;
  expect(coverageKind('ADB')).toBe('acc');
  expect(unclassifiedPlans([p])).toEqual(['B2000']);
});
it('holds Select Life and ambiguous WLS entries independently of older whole life',()=>{
  for(const code of ['WLSMS','RWLSMN',...ail.hold])expect(coverageKind(code)).toBeNull();
  // Impact prints numbered Select Life codes that AIL's list does not carry
  for(const code of ['WLS3FN','WLS3MN','WLS4FN','WLS4FS','WLS4MN','WLS7FN'])expect(coverageKind(code)).toBeNull();
  for(const code of ['WLR3FN','WLP3MN','WLEX4FN'])expect(coverageKind(code)).toBe('wl');
  expect(coverageKind('WLS18M')).toBe('wl');
  expect(coverageKind('STRC10FN')).toBe('term');
});

it('counts a declined application apart from lapsed policies on the insured summary', async () => {
  const { insuredBriefs } = await import('../src/pos/policy');
  const pol = (n: string, stage: string, status: string) => ({ policyNumber: n, name: 'DOE, ANN', first: '', last: '', age: '50', gender: 'Female', dob: '', owners: '', owner: '', payer: '', beneficiary: '', address: '', street: '', city: '', state: 'TX', zip: '', home: '', mobile: '', email: '', fix: [], spouseName: '', spouseDob: '', spouseGender: '', language: '', fields: { Stage: stage, StatusCode: status, IssueDate: '01/02/20', MonthlyBilling: '10.00' }, plans: [{ plan: 'LWLRMN', coverage: 5000, annPrem: 120, cease: '', age: '' }], comments: '', requirements: '', alerts: [], importedAt: 0 });
  const c = { id: 'x', first: 'Ann', last: 'Doe', list: 'POS', pos: { policies: [pol('1', 'Active', 'Premium Paying'), pol('2', 'Lapsed', 'Lapsed'), pol('3', 'Lapsed', 'Declined')] } } as never;
  const [b] = insuredBriefs(c, Date.UTC(2026, 11, 22));
  expect(b).toMatchObject({ active: 1, lapsed: 1, declined: 1, wl: 5000 });
});

it('keeps reduced paid-up coverage in force with no premium due', async () => {
  const { insuredBriefs, monthlyOf, policyStatus } = await import('../src/pos/policy');
  const pol = (n: string, stage: string, status: string, monthly: string, plan: string, cov: number, prem: number) => ({ policyNumber: n, name: 'DOE, ANN', first: '', last: '', age: '70', gender: 'Female', dob: '', owners: '', owner: '', payer: '', beneficiary: '', address: '', street: '', city: '', state: 'TX', zip: '', home: '', mobile: '', email: '', fix: [], spouseName: '', spouseDob: '', spouseGender: '', language: '', fields: { Stage: stage, StatusCode: status, IssueDate: '01/02/05', MonthlyBilling: monthly }, plans: [{ plan, coverage: cov, annPrem: prem, cease: '', age: '' }], comments: '', requirements: '', alerts: [], importedAt: 0 });
  const rpu = pol('1', 'Active', 'Reduced Paid Up', '', 'LWLRFN', 3200, 180);
  const c = { id: 'x', first: 'Ann', last: 'Doe', list: 'POS', pos: { policies: [rpu, pol('2', 'Active', 'Premium Paying', '12.00', 'RWLRFN', 5000, 144), pol('3', 'Active', 'Paid-Up', '', 'ADB', 2000, 30)] } } as never;
  expect(policyStatus(rpu as never)).toBe('Paid up');
  expect(monthlyOf(rpu as never)).toBe(0);
  const [b] = insuredBriefs(c, Date.UTC(2026, 11, 22));
  expect(b).toMatchObject({ active: 3, wl: 8200, acc: 2000, monthly: 12 });
});

it('never counts old billing amounts on a paid-up policy, and keeps them on the record', async () => {
  const { insuredBriefs, monthlyOf, houseFacts } = await import('../src/pos/policy');
  const pol = (n: string, fields: Record<string, string>) => ({ policyNumber: n, name: 'DOE, ANN', first: '', last: '', age: '70', gender: 'Female', dob: '', owners: '', owner: '', payer: '', beneficiary: '', address: '', street: '', city: '', state: 'TX', zip: '', home: '', mobile: '', email: '', fix: [], spouseName: '', spouseDob: '', spouseGender: '', language: '', fields: { Stage: 'Active', IssueDate: '01/02/05', ...fields }, plans: [{ plan: 'LWLRFN', coverage: 3200, annPrem: 180, cease: '', age: '' }], comments: '', requirements: '', alerts: [], importedAt: 0 });
  const stale: Record<string, string>[] = [{ StatusCode: 'Reduced Paid Up', AnnualBilling: '180.00' }, { StatusCode: 'Reduced Paid Up', MonthlyBilling: '14.50' }, { StatusCode: 'Paid-Up', MonthlyBilling: '14.50', AnnualBilling: '180.00' }, { StatusCode: 'Premium Paying', Stage: 'Paid Up', MonthlyBilling: '9.00' }];
  for (const f of stale) {
    const p = pol('1', f);
    expect(monthlyOf(p as never)).toBe(0);
    const c = { id: 'x', first: 'Ann', last: 'Doe', list: 'POS', pos: { policies: [p] } } as never;
    expect(insuredBriefs(c, Date.UTC(2026, 11, 22))[0]).toMatchObject({ active: 1, wl: 3200, monthly: 0 });
    expect(houseFacts(c, Date.UTC(2026, 11, 22)).monthly).toBe(0);
    expect(p.fields).toMatchObject(f);
  }
  expect(monthlyOf(pol('2', { StatusCode: 'Premium Paying', MonthlyBilling: '14.50' }) as never)).toBe(14.5);
});

it('shows only an owner Impact recorded; call priority still assumes the insured owns an unowned policy', async () => {
  const { insuredBriefs, ownerPayerOf, houseFacts } = await import('../src/pos/policy');
  const p = { policyNumber: '1', name: 'LANE, MORGAN', first: 'MORGAN', last: 'LANE', age: '50', gender: 'Male', dob: '', owners: '', owner: '', payer: '', beneficiary: '', address: '', street: '', city: '', state: 'TX', zip: '', home: '', mobile: '', email: '', fix: [], spouseName: '', spouseDob: '', spouseGender: '', language: '', fields: { Stage: 'Active', StatusCode: 'Premium Paying', IssueDate: '01/02/20', MonthlyBilling: '10.00' }, plans: [{ plan: 'LWLRMN', coverage: 5000, annPrem: 120, cease: '', age: '' }], comments: '', requirements: '', alerts: [], importedAt: 0 };
  const c = { id: 'x', first: 'Morgan', last: 'Lane', list: 'POS', pos: { policies: [p] } } as never;
  expect(ownerPayerOf(c, 'Morgan Lane', 'recorded')).toEqual({ owner: 0, payer: 0 });
  expect(ownerPayerOf(c, 'Morgan Lane')).toEqual({ owner: 1, payer: 1 });
  expect(insuredBriefs(c, 1)[0]).toMatchObject({ owners: [], payers: [] });
  expect(houseFacts(c, 1).owner).toBe('');
});

import {calculationKind,SOURCE_EXACT_APPROVED} from '../src/ail/coverage';
it('counts only the approved exact spellings in both classifiers',()=>{
  expect(SOURCE_EXACT_APPROVED).toBe(false);
  for(const [kind,codes] of Object.entries({
    wl:['LLPU65MS','LLPU65FS','LPU65MS','MWLEMS','MWLPF','MWLRF','MWLRM','YWLRF','MLPU65M','SRGWL4FN'],
    term:['NTRC4FN','NTRC4MN','NTRC10MN','MTRC10Y']
  })) for(const code of codes){
    expect(coverageKind(code)).toBe(kind);
    expect(calculationKind(code)).toBe(kind);
    expect(coverageKind(' '+code.toLowerCase()+' ')).toBe(kind);
    expect(planToVerify(code)).toBe(code);
  }
  for(const code of ['LLPU65MN','LLPU65M5','MTRC1OY','NTRC4FS','SRWL4FN','SRGWL3MN','SRGWL4FS','3LPU65MN','MLPU65F','YLPU65M','LPU80','WLSFN','WLSMN','WLSMS','RWLSFN','RWLSMN','RWLSMS','TLCH','STRC10MS']){
    expect(coverageKind(code),code).toBeNull();
    expect(calculationKind(code),code).toBeNull();
  }
});
it('adds insured term and life once while preserving premiums, accident riders and inactive history',()=>{
  const p=record('LANE, AVERY');
  p.fields.MonthlyBilling='33.50';
  p.plans=[['WP',10000],['MWLRM',10000],['MTRC10Y',25000],['ADB',10000],['TERM ILL',10000],['TLCH',5000]].map(([plan,coverage])=>({plan:String(plan),coverage:Number(coverage),age:'',cease:'',annPrem:0}));
  const policies=[p,...['Lapsed','Pending','Declined','Withdrawn'].map(status=>({...p,fields:{Stage:status,StatusCode:status}}))];
  const [b]=insuredBriefs({pos:{policies}} as Contact,Date.now());
  expect(b).toMatchObject({wl:10000,term:25000,acc:10000,monthly:33.5});
  expect(lifeOnPolicy(p)).toBe(35000);
  expect(unclassifiedPlans([p])).toEqual(['TLCH']);
});
it('counts MLPU65M as life without assuming it is already paid up or including Select Life',()=>{
  const p=record('LANE, AVERY');
  p.fields.MonthlyBilling='23.15';
  p.plans=['MLPU65M','RWLSMS'].map(plan=>({plan,coverage:plan==='MLPU65M'?9000:100000,age:'',cease:'',annPrem:0}));
  expect(lifeOnPolicy(p)).toBe(9000);
  expect(unclassifiedPlans([p])).toEqual(['RWLSMS']);
  expect(insuredBriefs({pos:{policies:[p]}} as Contact,Date.now())[0]).toMatchObject({wl:9000,monthly:23.15});
});

import {assignHouseholdNumber,peopleFromPolicies,dialBlock} from '../src/pos/policy';
it('keeps assignment, history, role and opt-out through a reimport',()=>{
 const line={id:'n',num:'3055550123',label:'Mobile',tries:7,from:'P1',last:{at:5,result:'wrong' as const}};
 const policy={...record('LANE, AVERY'),policyNumber:'P1',mobile:line.num,spouseName:'',home:'',beneficiary:''};
 const c={pos:{policies:[policy],stop:[line.num],people:[{id:'a',name:'Avery Lane',roles:['Insured'],numbers:[line]},{id:'b',name:'Sam Lane',roles:['Payer'],numbers:[]}]}} as unknown as Contact;
 const moved=assignHouseholdNumber(c,'n','b','Parent');
 expect(dialBlock(moved,line.num)).toBeTruthy();
 const people=peopleFromPolicies([policy],moved.pos!.people);
 expect(people.find(p=>p.id==='a')!.numbers).toEqual([]);
 expect(people.find(p=>p.id==='b')!).toMatchObject({relationship:'Parent',roles:['Payer'],numbers:[line]});
 expect(people.flatMap(p=>p.numbers)).toEqual([line]);
 expect(assignHouseholdNumber(c,'n','missing','Child')).toBe(c);
 expect(assignHouseholdNumber(c,'n','','Parent','Sam Lane')).toBe(c);
 expect(assignHouseholdNumber(c,'n','','Friend','Jo Green').pos!.people?.at(-1)).toMatchObject({name:'Jo Green',relationship:'Friend',numbers:[line]});
});
