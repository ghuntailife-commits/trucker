import { describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import { parsePolicies, planPosImport, posImportChanges, insuredBriefs, houseFacts, unclassifiedPlans, policyStatus, monthlyOf, allNumbers, callable, dialBlock, fixOf } from '../src/pos/policy';
import { coverageKind } from '../src/pos/policy';
import ail from '../src/pos/ailIndex.json';
import { TAGS } from '../src/rules/tags';
import type { Contact } from '../src/rules/types';

// Made-up Impact pages run through the extension's own reconcile step and then Dispatch's import preview, end to end.
async function extension() {
  const out = await build({ entryPoints: ['tools/impact-import/batch.mjs'], bundle: true, format: 'esm', write: false, platform: 'node' });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')) as Promise<{ reconcile: (p: unknown[]) => { count: number; text: string; held: unknown[]; repeats: number } }>;
}
type P = { id: string; first?: string; last?: string; age?: number; gender?: string; owners?: string; owner?: string; payer?: string; home?: string; mobile?: string; zip?: string;
  stage?: string; status?: string; monthly?: string; annual?: string; plans: [string, number, number][]; alert?: string };
const page = (p: P, assoc = false) => {
  const { first = 'AVERY', last = 'LANE', age = 70, gender = 'Female' } = p;
  return `${assoc ? 'Associated Household Policies' : `Policy Details\n${last}, ${first} ${age} ${gender}\nOwner(s):\n${p.owners ?? 'Insured'}`}
Insured
${last} ${first}
20 TEST ST MIAMI FL ${p.zip ?? '33127'}
Home: ${p.home ?? ''}
Mobile: ${p.mobile ?? '3055550132'}
Owner: ${p.owner ?? ''}
Payer: ${p.payer ?? ''}
MonthlyBilling ${p.monthly ?? ''}
AnnualBilling ${p.annual ?? ''}
PolicyNumber ${p.id}
StatusCode ${p.status ?? 'Premium Paying'}
Stage ${p.stage ?? 'Active'}
Plan Coverage AnnPrem Cease Age
${p.plans.map(([c, cov, prem]) => `${c} ${cov.toFixed(2)} ${prem.toFixed(2)} 01/50 ${age}`).join('\n')}
Comments: Sample
Requirements:${p.alert ? `\n${p.alert}` : ''}`;
};
let n = 0;
const nextId = () => `h${++n}`;

describe('Impact pages → extension → Dispatch import preview (fictional)', () => {
  it('keeps every policy and plan row, and totals follow the POS rules', async () => {
    const { reconcile } = await extension();
    const senior = ail.senior.filter(code=>ail.approved.includes(code));
    expect(senior).toHaveLength(14);
    const pages = [
      // household 1: two insureds, owner and payer recorded, a paid-up policy with stale billing, a declined and a lapsed one
      page({ id: '7100001', plans: [['LWLRFN', 15000, 214.2], ['ADB', 15000, 18], ['WP', 0, 12]], monthly: '20.35', owner: 'LANE AVERY', payer: 'LANE JORDAN' })
        + '\n' + page({ id: '7100002', first: 'JORDAN', gender: 'Male', age: 72, plans: [['STRC10FN', 50000, 310.8]], monthly: '25.90' }, true),
      page({ id: '7100003', plans: [['LWLRFN', 3200, 180]], status: 'Reduced Paid Up', annual: '180.00', monthly: '14.50' }),
      page({ id: '7100004', plans: [['RWLRFS', 7000, 140]], stage: 'Lapsed', status: 'Declined' }),
      page({ id: '7100005', plans: [['RWLRFN', 5000, 120]], stage: 'Lapsed', status: 'Lapsed' }),
      // household 2: every approved senior code, an unknown code, Select Life, a wrong-number marker, another office's routing notice
      page({ id: '7200001', first: 'RILEY', last: 'STONE', zip: '33128', mobile: 'DO NOT CALL', home: '3055550199', monthly: '50.00',
        plans: [...senior.map((c, i) => [c, 1000 + i, 12] as [string, number, number]), ['QZ12XY', 2000, 30], ['WLSMS', 9000, 90]],
        alert: 'This household has additional policies routing to a different SGA office.' }),
      // the same page read twice (Impact shows it under two entries)
      page({ id: '7100003', plans: [['LWLRFN', 3200, 180]], status: 'Reduced Paid Up', annual: '180.00', monthly: '14.50' }),
    ];
    const batch = reconcile(pages);
    expect(batch.held).toEqual([]);
    expect(batch.repeats).toBe(1);
    expect(batch.count).toBe(6);
    const policies = parsePolicies(batch.text, Date.UTC(2026, 11, 22));
    expect(policies.map(p => p.policyNumber).sort()).toEqual(['7100001', '7100002', '7100003', '7100004', '7100005', '7200001']);
    expect(policies.reduce((s, p) => s + p.plans.length, 0)).toBe(3 + 1 + 1 + 1 + 1 + 16);

    const plan = planPosImport(policies, [], { now: 1, nextId });
    expect(plan.every(l => l.action === 'new')).toBe(true);
    const { added } = posImportChanges(plan);
    expect(added).toHaveLength(2);
    const lane = added.find(c => c.last.toUpperCase() === 'LANE')!, stone = added.find(c => c.last.toUpperCase() === 'STONE')!;

    const [avery, jordan] = insuredBriefs(lane, Date.UTC(2026, 11, 22));
    expect(avery).toMatchObject({ wl: 15000 + 3200, acc: 15000, term: 0, active: 2, lapsed: 1, declined: 1, owners: ['Avery Lane'], payers: ['Jordan Lane'] });
    expect(avery.monthly).toBeCloseTo(20.35, 2);                  // paid-up adds nothing despite its old billing amounts
    expect(jordan).toMatchObject({ term: 50000, owners: [], payers: [] });   // nothing recorded, nothing shown
    expect(policyStatus(policies.find(p => p.policyNumber === '7100003')!)).toBe('Paid up');
    expect(monthlyOf(policies.find(p => p.policyNumber === '7100003')!)).toBe(0);

    const [riley] = insuredBriefs(stone, Date.UTC(2026, 11, 22));
    expect(riley.wl).toBe(senior.reduce((s, _c, i) => s + 1000 + i, 0));   // all 14 approved codes count; Select Life and unknown do not
    for (const c of senior) expect(coverageKind(c)).toBe('wl');
    expect(unclassifiedPlans(stone.pos!.policies)).toEqual(expect.arrayContaining(['QZ12XY', 'WLSMS']));
    expect(stone.pos!.policies[0].alerts.join(' ')).toMatch(/different SGA office/);
    // Impact's DO NOT CALL is a wrong number to replace, not an opt-out: the household stays callable on its other number
    expect(fixOf(stone.pos!.policies[0])).toEqual([{ which: 'mobile', text: 'DO NOT CALL' }]);
    expect(callable(stone).map(x => x.n.num)).toEqual(['3055550199']);
    expect(dialBlock(stone, '3055550199')).toBe('');
    expect(houseFacts(stone, 1).coverage).toBe(riley.wl);
  });

  it('a repeat import refreshes, keeps a genuine opt-out blocked, and never joins on a shared phone alone', async () => {
    const { reconcile } = await extension();
    const text = reconcile([page({ id: '7300001', plans: [['LWLRMN', 10000, 120]], monthly: '10.00' })]).text;
    const [c0] = posImportChanges(planPosImport(parsePolicies(text, 1), [], { now: 1, nextId })).added;
    const optedOut: Contact = { ...c0, tag: TAGS.dnc };
    const again = planPosImport(parsePolicies(text, 2), [optedOut], { now: 2, nextId });
    expect(again.map(l => l.action)).toEqual(['update']);
    const [c1] = posImportChanges(again).changed;
    expect(c1.tag).toBe(TAGS.dnc);
    expect(callable(c1)).toEqual([]);
    expect(allNumbers(c1).every(x => dialBlock(c1, x.n.num) !== '')).toBe(true);
    // someone else at the same phone and ZIP is not merged into this household without the agent choosing
    const other = reconcile([page({ id: '7300009', first: 'CASEY', last: 'MOORE', plans: [['LWLRMN', 5000, 60]], monthly: '5.00' })]).text;
    const line = planPosImport(parsePolicies(other, 3), [c1], { now: 3, nextId })[0];
    expect(line.action === 'new' || line.action === 'review').toBe(true);
  });
});

it('keeps literal AD&D alongside ADB without increasing life coverage or inventing premiums', async () => {
  const { reconcile } = await extension();
  const text = page({id:'7320011', plans:[['LWLRMN',25000,120],['AD&D',50000,0],['ADB',30000,12],['STRC10FN',75000,120]]});
  for (const raw of [text, text.replace('AD&D ', 'SemiBilling  10.00    AD&D ')]) {
    const result = reconcile([{text:raw,rows:[4]}]);
    expect(result.held).toEqual([]);
    const policies = parsePolicies(result.text, 1);
    expect(policies[0].plans.map(x=>x.plan)).toEqual(['LWLRMN','AD&D','ADB','STRC10FN']);
    const [contact] = posImportChanges(planPosImport(policies, [], { now:1,nextId })).added;
    expect(insuredBriefs(contact,1)[0]).toMatchObject({adAndD:50000,adb:30000,monthly:21,wl:25000,term:75000});
    expect(houseFacts(contact,1).coverage).toBe(100000);
  }
  expect(reconcile([{text,rows:[5]}]).held).toHaveLength(1);
});
import { hospitalBenefits } from '../src/pos/policy';
it('raw hospital and embedded AD&D import once with a daily amount and one premium',async()=>{
 const {reconcile}=await extension();
 const raw=page({id:'9870001',age:50,plans:[['A71MRIFL',400,71.28],['AD&D',40000,0]]}).replaceAll('01/50','10/74');
 const res=reconcile([{text:raw,rows:[2]}]);
 expect(res.held).toEqual([]);expect(res.count).toBe(1);
 const parsed=parsePolicies(res.text,1);expect(parsed[0].plans).toHaveLength(2);
 const [c]=posImportChanges(planPosImport(parsed,[],{now:1,nextId})).added;
 expect(houseFacts(c,1).coverage).toBe(0);expect(monthlyOf(parsed[0])).toBeCloseTo(5.94);
 expect(insuredBriefs(c,1)[0]).toMatchObject({active:1,adAndD:40000,acc:40000,wl:0,term:0});
 expect(hospitalBenefits(parsed)).toEqual([{plan:'A71MRIFL',perDay:400}]);expect(unclassifiedPlans(parsed)).toEqual([]);
 expect(posImportChanges(planPosImport(parsed,[c],{now:2,nextId})).added).toHaveLength(0)
})
