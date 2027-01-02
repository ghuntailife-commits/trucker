import { describe, it, expect } from 'vitest';
import { actionFor, comparePolicies, decodeIcmInput, matchEvidence, policyTrails, rememberReview, reviewedPolicies, type IcmSnapshots, type WeeklyPreview } from '../src/productionPilot/icmPreview';
import { buildPilot } from '../src/productionPilot/view';
import { emptyDoc } from '../src/productionPilot/doc';
import type { SaleFact } from '../src/productionPilot/sales';

const now = Date.parse('2027-01-02T10:00Z'), period = '2027, Week 01, Dec 31';
const payee = 'DEMO99', writer = 'WRITER', policy = '00123456';
const submitted = { section: 'Business in Hold Queue', submitted: '2026-12-10', run: '2026-12-16', type: 'eApp', line: 'LIFE', alp: 90000, trailer: '' } as const;
const returned = { section: 'Returned Initial Premium', type: 'RES', run: '2026-12-30', line: 'LIFE', plan: 'Example', alp: -90000, impact: -90000, trailer: 'IPNSF' } as const;
const withdrawal = { ...returned, section: 'Lost Business', type: 'WTH', trailer: 'IPNS2', impact: 0 } as const;
const row = { policy, writer, own: true as const, person: 'EXAMPLE, PAT', events: [returned, withdrawal] };
const advance: WeeklyPreview = { kind: 'weeklyPreview', source: 'advance', payee, period, rows: [row] };
const submit: WeeklyPreview = { ...advance, source: 'submit', rows: [{ ...row, events: [submitted] }] };
const bonus = { kind: 'wgbPreview', payee, period, month: 'December', net: 250000, eligible: 246000, benchmark: 260000, weekly: 0, qualityType: 'NTG', qualityBps: 9035, adjustmentBps: 10000, paid: 0 };
const decode = (x: unknown) => decodeIcmInput(JSON.stringify(x), 7);

describe('Private comparisons over the ICM connection', () => {
  it('sends only the ID for each comparison and keeps even large previews out of the server request', () => {
    const large = { ...advance, rows: Array.from({ length: 139 }, (_, i) => ({ ...row, policy: 'DEMO' + i })) };
    for (const preview of [submit, advance, bonus, large]) {
      expect(decode(preview)).toEqual({ body: { action: 'icmIdentity', payee }, preview });
    }
    expect(decode({ ...advance, rows: Array(500).fill(row) })).toBeNull();
    expect(decodeIcmInput('broken payload', 7)).toBeNull();
  });
  it('isolates previously supported automatic monthly updates and refuses unexpected data', () => {
    const pair = { gross: 870, net: 410 };
    const report = { payee, selectedPayee: payee, scope: 'Personal', week: 1, selectedWeek: 1, asOf: '2026-12-31',
      months: ['2026-12', '2026-11'].map(month => ({ month, life: pair, health: { gross: 0, net: 0 }, total: pair })) };
    expect(decode(report)?.body).toEqual({ action: 'icmMTD', expected: 7, report });
    expect(decode(payee)?.body).toEqual({ action: 'icmIdentity', payee });
    expect(decode({ ...report, rows: [row] })).toBeNull();
    expect(decode({ ...report, months: report.months.map(m => ({ ...m, person: 'Example' })) })).toBeNull();
  });
  it('rejects unverified owners, malformed dates, mixed sources and duplicate policies', () => {
    for (const bad of [
      { ...advance, period: '2027, Week 00, Dec 31' }, { ...advance, period: '2026, Week 02, Feb 30' },
      { ...advance, rows: [row, row] }, { ...advance, source: 'submit' }, { ...submit, source: 'advance' },
      { ...bonus, qualityType: 'Custom' }, { ...bonus, weekly: 0.5 }, { ...bonus, paid: null },
      ...[{ person: "Example, Pat 202-555-0123" }, { own: false }, { own: null }, { writer: '' }, { policy: 123456 }, { events: [] },
        { events: [{ ...returned, impact: undefined }] }, { events: [{ ...returned, run: '2026-12-32' }] }]
        .map(patch => ({ ...advance, rows: [{ ...row, ...patch }] })),
    ]) expect(decode(bad)).toBeNull();
  });
});

const sale: SaleFact = { name: 'Pat Example', contactId: 'a', at: Date.parse('2026-12-22T17:00Z'), type: 'Standard', from: 'Sample', spouse: false, original: 90000, countable: 0, noProdAt: now, declinedAt: null, month: null, countsAt: null };
function pilot(facts = [sale]) {
  return buildPilot({ facts, now, doc: emptyDoc(), tz: 'America/New_York', unreadable: 0 });
}
function linked() {
  const p = pilot();
  const id = [...p.people.keys()][0];
  p.doc.policies.p = { id: 'p', number: policy, app: '', writer, at: now, insuredId: id };
  p.doc.tracks[id] = { stages: {}, tags: { netted: { at: now, day: '2026-12-14', note: '' } } };
  p.doc.credits.a = { id: 'a', policyId: 'p', month: '2026-12', net: -90000, gross: 0, run: returned.run, note: '', seq: 1, at: now, ref: '', voided: null, maybe: [], was: [] };
  return p;
}

describe('Read-only deal comparisons', () => {
  it('separates a signed reversal from a zero-credit withdrawal and a prior Dispatch status', () => {
    const p = linked(), before = structuredClone(p);
    const [result] = comparePolicies(p, advance);
    expect(result.match).toBe('policy');
    expect(result.saved?.status).toContain('Netted');
    expect(result.events[0].comparison).toContain('net · 2026-12');
    expect(result.events[0].action).toContain('MOD');
    expect(result.events[1].action).toContain('Withdrawal');
    expect(result.events[1].comparison).toContain('Zero posted');
    expect(p).toEqual(before);
  });
  it('never treats archived production dates on held entries or later releases as credited production', () => {
    const [result] = comparePolicies(linked(), submit);
    expect(result.events[0]).toMatchObject({ comparison: '', action: expect.stringContaining('On hold') });
    expect(actionFor({ ...submitted, section: 'Released from Hold Queue' })).toContain('Check Advance Details');
    expect(actionFor({ ...returned, trailer: 'IPINV' })).toContain('Invalid bank account');
    expect(actionFor({ ...returned, type: 'CAN' })).toContain('Cancellation');
  });
  it('suggests a unique original amount and name only and never creates a match', () => {
    expect(comparePolicies(pilot(), advance)[0].match).toBe('possible');
    for (const facts of [[{ ...sale, name: 'Sam Example' }], [{ ...sale, original: 12300 }], [sale, sale], [sale, { ...sale, contactId: 'b' }]]) {
      expect(comparePolicies(pilot(facts), advance)[0].match).toBe('review');
    }
    const p = pilot();
    const results = comparePolicies(p, { ...advance, source: 'advance', rows: [row, { ...row, policy: '12345678' }] });
    expect(results.every(x => x.match === 'review' && !x.saved)).toBe(true);
    expect(p.doc).toEqual(emptyDoc());
  });
  it('does not let an old policy for the same name and $800 ALP suggest or hide a December sale', () => {
    const p = pilot([{...sale, original:80000}]);
    const report = (policy:string, period:string, run:string): WeeklyPreview => ({
      kind:'weeklyPreview', source:'advance', payee, period,
      rows:[{...row,policy,events:[{...returned,section:'Submit',type:'SUB',trailer:'',alp:80000,impact:80000,run}]}],
    });
    const old = report('OLD1','2025, Week 13, Mar 28','2025-03-28');
    const recent = report('NEW2',period,'2026-12-30');
    expect(comparePolicies(p,old)[0]).toMatchObject({match:'review',saved:null});
    const {trails} = reviewedPolicies({history:[recent,old]});
    const result=matchEvidence(p,trails.map(t=>({...t,events:t.visits.flatMap(v=>v.events)})));
    expect(result.map(r=>[r.row.policy,r.match])).toEqual([['OLD1','review'],['NEW2','possible']]);
    expect(result[1].id).toBe([...p.people.keys()][0]);
  });
  it('checks amount and date together, using submission day on Submit and run day on Advance', () => {
    // The late evening sale still belongs to Dec 22 in Dispatch.
    const p=pilot([{...sale,at:Date.parse('2026-12-23T02:00Z')}]);
    const release={...submitted,section:'Released from Hold Queue' as const,run:'2026-12-29'};
    const possibleSubmit=(events:Extract<WeeklyPreview,{source:'submit'}>['rows'][number]['events'])=>
      comparePolicies(p,{...submit,source:'submit',rows:[{...row,events}]})[0].match;
    expect(possibleSubmit([release])).toBe('review');
    expect(possibleSubmit([release,{...release,submitted:'2026-12-24',alp:70000}])).toBe('review');
    expect(possibleSubmit([{...release,submitted:'2026-12-22',run:''}])).toBe('possible');
    const prior={...returned,run:'2026-12-21'};
    const result=comparePolicies(p,{...advance,source:'advance',rows:[{...row,events:[prior,{...returned,alp:70000}]}]});
    expect(result[0].match).toBe('review');
    expect(comparePolicies(p,{...advance,source:'advance',rows:[{...row,events:[prior,returned]}]})[0].match).toBe('possible');
    expect(comparePolicies(linked(),submit)[0].match).toBe('policy');
  });
  it('keeps conflicting insureds, leading zeros, writer differences and detached links for review', () => {
    for (const patch of [{ number: '123456' }, { writer: 'other' }, { insuredId: null }, { insuredId: 'unknown' }]) {
      const p = linked();
      Object.assign(p.doc.policies.p, patch);
      expect(comparePolicies(p, advance)[0].match).toBe('review');
    }
    const p = linked();
    [...p.people.values()][0].name = 'Other Person';
    expect(comparePolicies(p, advance)[0].match).toBe('review');
  });
  it('flags repeated signed rows and excludes voided entries', () => {
    const p = linked();
    p.doc.credits.b = { ...p.doc.credits.a, id: 'b' };
    expect(comparePolicies(p, advance)[0].events[0].comparison).toContain('Several');
    p.doc.credits.b.voided = p.doc.credits.a.voided = { why: 'replaced', at: now };
    expect(comparePolicies(p, advance)[0].events[0].comparison).toContain('No saved credit');
  });
});

describe('In-memory statement history', () => {
  const held = { ...submit, period: '2026, Week 51, Dec 18' };
  const release = { ...submit, period: '2026, Week 52, Dec 24', rows: [{ ...row, person: 'Example,Pat',
    events: [{ ...submitted, section: 'Released from Hold Queue' as const }] }] };
  it('sorts across year end, replaces rather than adds a refreshed week and preserves zero rows', () => {
    const history = [advance, held, release, advance].reduce<IcmSnapshots>(rememberReview, {});
    const [t] = policyTrails(history);
    expect(t.visits.map(v => v.period)).toEqual([held.period, release.period, period]);
    expect(t.visits[2].events).toEqual([returned, withdrawal]);
    expect(policyTrails(rememberReview(history, { ...advance, rows: [] }))[0].visits).toHaveLength(2);
    expect(history.history).toHaveLength(3);
    expect(policyTrails({})).toEqual([]);
  });
  it('never combines conflicting names, writers or accounts and limits history per source', () => {
    const history = rememberReview(rememberReview({}, held), release);
    for (const patch of [{writer:'other'}, {person:'Another Person'}]) {
      expect(policyTrails(rememberReview(history, { ...advance, rows: [{ ...row, ...patch }] }))).toEqual([]);
    }
    expect(rememberReview(history, { ...advance, payee:'OTHER1' }).history).toHaveLength(1);
    let current = history;
    for (let i = 1; i <= 8; i++) current = rememberReview(current, { ...advance, period: '2027, Week 0' + i + ', Jan 01' });
    expect(current.history?.filter(x => x.source === 'advance')).toHaveLength(6);
    expect(current.history?.filter(x => x.source === 'submit')).toHaveLength(2);
  });
});
