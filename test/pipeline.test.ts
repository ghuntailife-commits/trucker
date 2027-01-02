import { describe, expect, it } from 'vitest';
import { emptyDoc, type Credit, type Doc } from '../src/productionPilot/doc';
import { pipeline, tally, creditState } from '../src/productionPilot/pipeline';
import { submitted, type SaleFact } from '../src/productionPilot/sales';
import { buildPilot } from '../src/productionPilot/view';

const now = Date.parse('2027-01-03T12:00:00Z'), jan = '2027-01', dec = '2026-12', tz = 'America/New_York';
const sale: SaleFact = {
  contactId: 'fictional', name: 'Jess Example', at: Date.parse('2026-12-21T05:00:00Z'), spouse: false,
  type: 'Standard', from: 'POS', original: 90000, countable: 90000, noProdAt: null, month: null, countsAt: null,
};
const make = (doc: Doc, facts = [sale]) => buildPilot({ facts, doc, unreadable: 0, tz, now });
const id = [...make(emptyDoc()).people.keys()][0];
const stamp = (day: string) => ({ day, note: '', at: now });
function linked() {
  const doc = emptyDoc();
  doc.policies.p = { id: 'p', app: '', number: '000123', writer: 'DEMO', insuredId: id, at: now };
  doc.tracks[id] = { stages: { sga: stamp('2026-12-27') }, tags: {} };
  return doc;
}
function add(d: Doc, patch: Partial<Credit> = {}) {
  const seq = Object.keys(d.credits).length + 1, key = 'credit' + seq;
  d.credits[key] = { id: key, policyId: 'p', seq, ref: key, run: '2026-12-30', month: jan, gross: 90000, net: 90000,
    maybe: [], note: '', voided: null, was: [], at: now, ...patch };
}

describe('Production sales tracker', () => {
  it('uses each insured’s assigned month and counts one copy per spot, consistent with submitted ALP', () => {
    const p = make(emptyDoc(), [sale, { ...sale }, { ...sale, name: 'Jules Example', spouse: true, month: dec }]);
    expect(pipeline(p, jan, tz)).toMatchObject([{ name: sale.name, id: null, submitted: 90000, review: true }]);
    expect(pipeline(p, dec, tz)).toMatchObject([{ name: 'Jules Example', submitted: 90000 }]);
    for (const month of [dec, jan]) {
      const total = pipeline(p, month, tz).reduce((n, x) => n + (x.submitted ?? 0), 0);
      expect(total).toBe(submitted(p.closes, month, tz).countable);
    }
    expect(pipeline(p, jan, 'America/Los_Angeles')).toEqual([]);
    expect(pipeline(make(linked(), [sale, { ...sale, countable: 80000 }]), jan)).toMatchObject([{ submitted: null, net: null }]);
  });
  it('distinguishes missing evidence, a manual mark, and a saved zero without inventing milestone dates', () => {
    const d = linked();
    add(d, { policyId: null, maybe: ['p'] });
    add(d, { voided: { at: now, why: 'duplicate' } });
    const [approved] = pipeline(make(d), jan);
    expect(approved.dates).toEqual({ sold: '2026-12-21', sga: '2026-12-27' });
    expect(approved).toMatchObject({ stage: 'sga', age: 7, net: null, gross: null });
    d.tracks[id].tags.netted = stamp('2026-12-29');
    expect(pipeline(make(d), jan)[0]).toMatchObject({ stage: 'uploaded', age: 5, net: null });
    add(d, { gross: 0, net: 0 });
    expect(pipeline(make(d), jan)[0]).toMatchObject({ stage: 'posted', age: 4, net: 0, flags: ['ALP differs'] });
  });
  it('keeps signed adjustments, pending policies and credits in other ICM months separate', () => {
    const d = linked();
    d.policies.q = { ...d.policies.p, id: 'q', number: '000124' };
    add(d);
    expect(pipeline(make(d), jan)[0].flags).toContain('Missing policy row');
    add(d, { month: dec, net: 30000 });
    add(d, { run: '2027-01-01', gross: 0, net: -60000 });
    const p = make(d), before = structuredClone(p);
    expect(pipeline(p, jan)[0]).toMatchObject({ net: 30000, gross: 90000, otherMonths: [dec], age: 2, review: true });
    expect(p).toEqual(before);
  });
  it('keeps each insured’s own production month when searching across months', () => {
    const d = linked(), facts = [sale, { ...sale, name: 'Jules Example', spouse: true, month: dec }];
    const spouse = [...make(d, facts).people.values()].find(x => x.spouse)!;
    d.policies.s = { ...d.policies.p, id: 's', number: '000125', insuredId: spouse.id };
    add(d, { net: 1100 });
    add(d, { net: 2200, month: dec });
    add(d, { net: 3300, policyId: 's' });
    add(d, { net: 4400, policyId: 's', month: dec });
    expect(pipeline(make(d, facts), null, tz)).toMatchObject([
      { month: jan, net: 1100, otherMonths: [dec] },
      { month: dec, net: 4400, otherMonths: [jan] },
    ]);
  });
  it('keeps work visible after posting and a reply, even if there are several items for the same insured', () => {
    const d = linked();
    add(d);
    d.tracks[id].tags.nsf = stamp('2027-01-01');
    d.items.m = { id: 'm', who: '', insuredId: id, policyId: 'p', kind: 'mod', text: 'Verify draft', ref: '',
      at: now, opened: '2027-01-01', due: '2027-01-03', state: 'waiting', listed: null, answer: null,
      reply: { day: '2027-01-02', what: 'Updated', check: '2027-01-03', at: now }, past: [] };
    d.items.n = { ...d.items.m, kind: 'note', id: 'n', state: 'open', text: 'Review note', reply: null };
    expect(pipeline(make(d), jan)).toMatchObject([{ stage: 'posted', submitted: 90000, net: 90000,
      age: 1, action: { key: 'n' }, flags: ['NSF', 'MOD', 'Sales note'] }]);
    d.tracks[id].tags.withdrawn = stamp('2027-01-03');
    expect(pipeline(make(d), jan)[0]).toMatchObject({ age: 0, net: 90000, flags: ['Withdrawn', 'MOD', 'Sales note'] });
  });
});

it('reconciles original ALP by insured without treating absent, zero or other-month rows alike',()=>{
  const d=linked();
  const facts=[sale, {...sale,name:'Kris Doe',contactId:'kris',original:70000,countable:70000}];
  const summary=()=>tally(pipeline(make(d,facts),jan,tz));
  add(d,{month:dec,net:90000});
  expect(summary()).toMatchObject({original:160000,pending:70000,aligned:0,different:90000});
  add(d,{gross:0,net:0});
  expect(summary()).toMatchObject({pending:70000,aligned:0,different:90000});
  add(d);
  expect(summary()).toMatchObject({pending:70000,aligned:0,different:90000});
  d.credits.credit1.voided={at:now,why:'Wrong report month'};
  expect(summary()).toMatchObject({pending:70000,aligned:90000,different:0});
  const conflict=pipeline(make(linked(),[sale,{...sale,countable:1000}]),jan);
  expect(tally(conflict)).toMatchObject({original:0,excluded:1});
});

it('requires review for adverse policy evidence even when saved amounts agree', () => {
  for (const tag of ['withdrawn','canceled','nsf'] as const) {
    const d=linked();
    add(d);
    d.tracks[id].tags[tag]=stamp('2027-01-01');
    const rows=pipeline(make(d),jan);
    expect(creditState(rows[0])).toBe('different');
    expect(tally(rows)).toMatchObject({different:90000,aligned:0});
  }
  const d=linked();
  add(d);
  const rows=pipeline(make(d),jan), attention=new Set([id]);
  expect(creditState(rows[0],attention)).toBe('different');
  expect(tally(rows,attention)).toMatchObject({different:90000,aligned:0});
  expect(tally(rows)).toMatchObject({different:0,aligned:90000});
});
it('uses the last live saved run and preserves reversal evidence after an offset', () => {
  const d=linked();
  add(d);
  add(d,{run:'2027-01-01',gross:0,net:40000});
  add(d,{run:'2026-12-31',gross:0,net:-40000});
  add(d,{run:'2027-01-02',voided:{at:now,why:'Invalid'}});
  const [r]=pipeline(make(d),jan);
  expect(r).toMatchObject({gross:90000,net:90000,dates:{posted:'2027-01-01'}});
  expect(creditState(r)).toBe('different');
  expect(r.flags).toContain('Negative adjustment');
});
it('shows new AWS work while preserving the earlier clearance date',()=>{
  const d=linked();
  d.tracks[id].stages={submitted:stamp('2026-12-21'),cleared:stamp('2026-12-22')};
  d.items.n={id:'n',who:'',insuredId:id,policyId:'p',kind:'note',text:'New requirement',ref:'',
    at:now,opened:'2027-01-01',due:null,state:'open',listed:null,answer:null,reply:null,past:[]};
  expect(pipeline(make(d),jan)[0]).toMatchObject({stage:'submitted',dates:{cleared:'2026-12-22'},flags:['Sales note']});
});
it('dates an open note by the note itself, never by the AWS filing',()=>{
  const d=linked();
  d.tracks[id].stages={submitted:stamp('2026-12-21')};
  expect(pipeline(make(d),jan)[0].noteOpened).toBeNull();
  const note={id:'n',who:'',insuredId:id,policyId:'p',kind:'note' as const,text:'New requirement',ref:'',
    at:now,opened:'2026-12-30' as string|null,due:null,state:'open' as const,listed:null,answer:null,reply:null,past:[]};
  d.items.n=note;
  d.items.q={...note,id:'q',kind:'form',opened:'2026-12-28'};
  d.items.m={...note,id:'m',kind:'mod',opened:'2026-12-22'};
  d.items.z={...note,id:'z',state:'done',opened:'2026-12-21'};
  expect(pipeline(make(d),jan)[0]).toMatchObject({noteOpened:'2026-12-28',dates:{submitted:'2026-12-21'}});
  // With an undated note among them, no day is certain. Show none.
  d.items.q.opened=null;
  expect(pipeline(make(d),jan)[0].noteOpened).toBeNull();
});
