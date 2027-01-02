import { buildWorklist } from '../src/productionPilot/worklist';
import { describe, expect, it } from 'vitest';
import { requiredActions, salesAttention } from '../src/productionPilot/actions';
import { pipeline, tally } from '../src/productionPilot/pipeline';
import { emptyDoc, labelOf, type Credit, type Doc, type Item, type Report } from '../src/productionPilot/doc';
import { reviewedPolicies, withArchive, rememberReview, type IcmSnapshots, type WeeklyPreview } from '../src/productionPilot/icmPreview';
import type { SaleFact } from '../src/productionPilot/sales';
import { buildPilot } from '../src/productionPilot/view';

const now = Date.parse('2027-01-02T12:00:00Z');
const day = (n: number) => '2026-12-' + n;
const stamp = (n: number) => ({ day: day(n), at: now, note: '' });
const sale: SaleFact = { name: 'Alex Example', at: Date.parse(day(15) + 'T18:00Z'), spouse: false, original: 80000,
  contactId: 'test', type: 'Standard', countable: 80000, from: 'POS', month: null, countsAt: null, noProdAt: null, declinedAt: null };
const main = (doc = emptyDoc(), facts = [sale]) => buildPilot({ doc, now, facts, unreadable: 0, tz: 'America/New_York' });
const person = [...main().people.values()][0];
const id = person.id!;
const policy = '000001', writer = 'WR1', payee = 'DEMO1';
function linked() {
  const d = emptyDoc();
  d.labels[id] = labelOf(person);
  d.policies.p = { id: 'p', number: policy, writer, app: '', insuredId: id, at: now };
  d.tracks[id] = { tags: {}, stages: {} };
  return d;
}
const first = '2026, Week 51, Dec 18', later = '2026, Week 52, Dec 24', last = '2027, Week 01, Dec 31';
type Event = WeeklyPreview['rows'][number]['events'][number];
type Advance = Extract<Event, { impact: number }>;
const row = { policy, writer, person: 'EXAMPLE, ALEX', own: true as const };
const post = (n: number, impact: number, patch: Partial<Advance> = {}): Advance =>
  ({ section: 'Submit', type: 'SUB', line: 'LIFE', run: day(n), trailer: '', alp: 80000, impact, ...patch });
const advance = (period: string, ...events: Advance[]): Extract<WeeklyPreview, { source: 'advance' }> =>
  ({ kind: 'weeklyPreview', source: 'advance', period, payee, rows: [{ ...row, events }] });
const queue = (period: string, released = false, submitted = 16): WeeklyPreview =>
  ({ kind: 'weeklyPreview', source: 'submit', period, payee, rows: [{ ...row, events: [{ type: 'eApp', line: 'LIFE', run: day(17),
    trailer: '', alp: 80000, submitted: day(submitted), section: released ? 'Released from Hold Queue' : 'Business in Hold Queue' }] }] });
const snapshots = (...inputs: WeeklyPreview[]) => inputs.reduce<IcmSnapshots>(rememberReview, {});
const review = (d: Doc, ...inputs: WeeklyPreview[]) => requiredActions(main(d), snapshots(...inputs));
function credit(d: Doc, n: number, net: number, patch: Partial<Credit> = {}) {
  const seq = Object.keys(d.credits).length + 1, key = 'c' + seq;
  d.credits[key] = { id: key, month: '2026-12', run: day(n), ref: '', gross: net, net, policyId: 'p',
    maybe: [], note: '', seq, at: now, voided: null, was: [], ...patch };
}

describe('Action Required · personal weekly evidence', () => {
  it('keeps a dated hold until a release on the same submission, then verifies signed production', () => {
    const d = linked(), held = queue(first), release = queue(later, true);
    expect(review(d, held).map(a => a.group)).toEqual(['held']);
    expect(review(d, held, queue(later, true, 17))[0].group).toBe('held');
    expect(review(d, release, held, release).map(a => a.title)).toEqual(['Released from hold · verify credit']);
    expect(review(d, release, held, advance(last, post(30, 0, { trailer: 'NOPRD' })))[0].group).toBe('credit');
    expect(review(d, release, advance(last, post(30, 80000, { trailer: 'NOADV' })), held)).toEqual([]);
    expect(review(d, advance(last, post(30, 80000)), advance(last, post(30, 0)))[0].group).toBe('credit');
  });
  it('keeps same-day offsets together and a returned draft does not create an open MOD', () => {
    const d = linked(), pair = { section: 'Returned Initial Premium' as const, trailer: 'IPNSF', type: 'RES' };
    const rows = review(d, advance(first, post(17, -80000, pair), post(17, 80000, pair)));
    expect(rows.map(r => r.group)).toEqual(['draft']);
    expect(rows[0].next).toContain('$0 production');
    expect(rows[0].task).toBeUndefined();
    expect(review(d, advance(later, post(23, -80000, { ...pair, trailer: 'IPINV' }))).map(r => r.title)).toEqual(['Invalid account · IPINV']);
    expect(review(d, advance(later, post(23, -80000, { type:'RES' }), post(23, 81000, { type:'RES' })))).toEqual([]);
  });
  it('withdrawal after a reversal produces one signed loss and clears a stale NSF warning', () => {
    const d = linked();
    d.tracks[id].tags.nsf = stamp(17);
    const returned = advance(later, post(23, -80000, { type: 'RES', trailer: 'IPNSF' }));
    const closed = advance(last, post(30, 0, { section: 'Lost Business', type: 'WTH', trailer: 'IPNS2' }));
    const rows = review(d, closed, returned);
    expect(rows.map(a => a.group)).toEqual(['loss']);
    expect(rows[0].title).toContain('Withdrawal · -$800');
    expect(rows[0].evidence.join(' ')).toContain('$0 production');
    d.tracks[id].tags.withdrawn = stamp(30);
    expect(review(d, closed, returned)).toEqual([]);
  });
  it('allows only a confirmed identity to settle a credit check and never changes a record', () => {
    const d = emptyDoc(), shown = advance(first, post(18, 80000)), p = main(d), before = structuredClone(p);
    const rows = requiredActions(p, snapshots(shown));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ person: id, possible: true, group: 'credit' });
    expect(rows[0].evidence.join(' ')).toContain('No confirmed credit');
    expect(p).toEqual(before);
    const mismatch = queue(later);
    mismatch.rows[0].writer = 'Other';
    const conflicts = review(linked(), shown, mismatch);
    expect(conflicts.some(a => a.title === 'Conflicting report details' && !a.person)).toBe(true);
    expect(conflicts.some(a => a.key === 'sold|' + id)).toBe(true);
  });
  it('prevents competing policies across different weeks claiming a possible sale', () => {
    const other = advance(last, post(30, 50000));
    other.rows[0].policy = '123';
    const rows = review(emptyDoc(), queue(first), other);
    expect(rows.filter(r => r.source === 'ICM review').every(r => !r.person)).toBe(true);
  });
  it('leaves a prior cancellation behind a later positive run and a new adjustment', () => {
    const r = review(linked(), advance(last, post(17, -80000, { type: 'CAN' }), post(21, 80000, { type: 'REI' }), post(23, -6000, { type:'RES' })));
    expect(r[0].title).toContain('Production reversal · -$60');
  });
});

describe('Action Required · saved work', () => {
  const task: Item = { id:'work', kind:'mod', text:'Review amendment', policyId:'p', insuredId:id,
    due:'2027-01-01', opened:day(28), state:'open', at:now, ref:'', who:'', reply:null, answer:null, listed:null, past:[] };
  it('prioritizes overdue MODs, keeps waiting separate and drops closed work even when netted', () => {
    const d = linked();
    d.items.a = task;
    d.items.b = { ...task, id:'b', state:'waiting', due:null, reply:{ check:null, day:day(30), at:now, what:'Responded' } };
    d.items.c = { ...task, id:'c', state:'done', answer:{ day:day(31), at:now, proof:'Confirmed' } };
    d.tracks[id].tags.netted = stamp(28);
    const a = review(d);
    expect(a.map(t => t.task?.key)).toEqual(['work','b']);
    expect(a[0].when).toBe('1 day overdue');
    expect(a[1].when).toBe('Waiting');
  });
  it('routes the next check by sale stage without claiming a loss or inventing a deadline', () => {
    const d = linked();
    expect(review(d)[0].next).toContain('AWS');
    d.tracks[id].stages.sga = stamp(18);
    expect(review(d)[0].next).toContain('Weekly Submit');
    d.tracks[id].tags.showing = stamp(22);
    expect(review(d)[0].next).toContain('Advance Details');
    credit(d, 23, 0);
    expect(review(d)[0].group).toBe('credit');
    d.tracks[id].tags.canceled = stamp(23);
    expect(review(d)).toEqual([]);
    expect(requiredActions(main(emptyDoc(), [{...sale, noProdAt:now, countable:0}]))).toEqual([]);
    expect(requiredActions(main(emptyDoc(), [{...sale, declinedAt:now, countable:0}]))).toEqual([]);
    expect(pipeline(main(emptyDoc(), [{...sale, declinedAt:now, countable:0}]), null)[0]).toMatchObject({ flags:["Declined"], submitted:0, next:"Check the exclusion in Results" });
    expect(requiredActions(main(emptyDoc(), [sale, {...sale}]))).toEqual([]);
  });
  it('uses the later evidence even when an older archive is loaded last, and ignores voids', () => {
    const d = linked();
    credit(d, 21, -50000);
    credit(d, 22, 50000, { voided:{at:now, why:'wrong'} });
    const old = advance(first, post(18, -80000));
    expect(review(d, old).map(a => a.title)).toEqual(['-$500 net movement · December 2026']);
    expect(review(d, advance(last, post(30, 80000)), old)).toEqual([]);
  });
  it('never cancels saved ICM activity between printed months', () => {
    const d = linked();
    credit(d, 17, -7000, { month:'2026-11' });
    credit(d, 17, 7000);
    expect(review(d)[0].title).toBe('-$70 net movement · November 2026');
  });
  it('compares net changes only within a printed month, without counting older rows twice', () => {
    const d = linked();
    const report = (seq:number, net:number): Report => ({ id:'r'+seq, seq, at:now, asOf:day(18+seq), month:'2026-12', gross:200000, net, note:'', voided:null });
    d.reports.a = report(1,150000);
    d.reports.b = report(2,100000);
    credit(d,19,-50000);
    credit(d,20,-10000,{ month:'2026-11' });
    credit(d,20,-20000);
    expect(review(d).find(a => a.month)?.title).toBe('-$300 unexplained net change');
    credit(d,20,-30000);
    expect(review(d).some(a => a.month)).toBe(false);
    d.reports.b.net = 160000;
    credit(d,20,70000);
    expect(review(d).find(a => a.month)?.title).toBe('-$100 difference from saved rows');
  });
});

describe('Production worklist', () => {
  const task = (key: string, kind: Item['kind'], due: string | null): Item => ({
    id:key, kind, insuredId:id, policyId:'p', who:'', ref:'', text:'Review requirement', opened:day(29),
    due, state:'open', at:now, reply:null, answer:null, listed:null, past:[],
  });
  it('shows the earlier check date, keeps the actual deadline, and excludes resolved notes', () => {
    const d = linked();
    d.items.a = task('a','form','2027-01-04');
    d.items.b = { ...task('b','mod','2027-01-07'), state:'waiting', reply:{day:day(30), what:'Sent', check:'2027-01-02', at:now} };
    d.items.c = { ...task('c','note',day(31)), state:'done', answer:{day:day(30),proof:'Cleared',at:now} };
    d.items.d = task('d','note',day(31));
    const p = main(d), list = buildWorklist(p, requiredActions(p, {}));
    expect(list.open.map(a => a.key)).toEqual(['d','b','a']);
    expect(list.waiting[0]).toMatchObject({ timing:'Check today', urgent:true, task:{due:'2027-01-07'} });
    expect(list.checks.some(a => a.task)).toBe(false);
    expect(list.open.filter(a => a.kind === 'note')).toHaveLength(2);
    expect(p.done).toHaveLength(1);
  });
  it('keeps provisional Impact findings separate, even when policy tails coincide', () => {
    const d=linked();
    d.items.a=task('a','mod',null);
    const p=main(d), checks=requiredActions(p,{});
    checks.push({key:'impact|1', name:'MODs', policy:'••••0001', group:'impact', source:'Impact review',
      rank:4, when:'Review', title:'Needs review', date:'', next:'Verify', evidence:[]});
    const w=buildWorklist(p,checks);
    expect(w.open).toHaveLength(2);
    expect(w.open.find(x=>x.preview)?.task).toBeUndefined();
    expect(w.checks.some(a=>a.key==='impact|1')).toBe(false);
  });
});

it('keeps a second line held after a partial release and credit on the same policy and date',()=>{
  const d=linked();
  const submit=(period:string,events:Extract<Event,{submitted:string}>[]):WeeklyPreview=>
    ({kind:'weeklyPreview',source:'submit',period,payee,rows:[{...row,events}]});
  const life={type:'eApp',line:'LIFE',alp:64000,submitted:day(16),run:day(17),trailer:'',section:'Business in Hold Queue' as const};
  const health={...life,line:'A&H',alp:16000};
  const held=submit(first,[life,health]);
  const partial=submit(later,[{...life,section:'Released from Hold Queue'}]);
  const complete=submit(last,[{...health,section:'Released from Hold Queue'}]);
  const paidLife=advance(later,post(21,64000,{alp:64000}));
  credit(d,21,64000);
  const [open]=review(d,partial,paidLife,held);
  expect(open.group).toBe('held');
  expect(open.title).toContain('A&H $160');
  expect(open.title).not.toContain('LIFE');
  expect(review(d,held,partial,paidLife,complete).some(a=>a.group==='held')).toBe(false);
  const paidHealth=advance(last,post(29,16000,{line:'A&H',alp:16000}));
  expect(review(d,held,partial,paidLife,paidHealth).some(a=>a.group==='held')).toBe(false);
});


describe('Archived weekly checks stay relevant to Dispatch',()=>{
  function archived(d: Doc, input: WeeklyPreview) {
    const { payee: _owner, ...report } = input;
    d.weekly = { [report.source + '|2026|51']: report };
    const before = structuredClone(d);
    const checks = requiredActions(main(d), withArchive(d, {}));
    expect(d).toEqual(before);
    return checks.filter(a => a.source === 'Saved weekly history');
  }

  it('flags an archived withdrawal when the saved policy differs by leading zeros without linking it',()=>{
    const d = linked();
    d.policies.p.number = '13';
    credit(d,16,80000);
    const report = advance(first, post(17,-80000,{section:'Lost Business',type:'WTH'}));
    report.rows[0].policy = '00013';
    const losses = archived(d, report).filter(a => a.group === 'loss');
    expect(losses).toHaveLength(1);
    expect(losses[0].policy).toBe('00013');
    expect(losses[0].person).toBeFalsy();
    const sales = pipeline(main(d), '2026-12');
    expect(tally(sales).aligned).toBe(80000);
    expect(tally(sales, salesAttention(losses))).toMatchObject({aligned:0, different:80000});
    expect(sales[0].net).toBe(80000);
  });

  it('keeps a withdrawal for review when two archived policies fit one sale and links neither',()=>{
    const report = advance(first, post(17,-80000,{section:'Lost Business',type:'WTH'}));
    report.rows.push({...row,policy:'000002',events:[post(17,80000)]});
    const checks = archived(emptyDoc(), report);
    expect(checks).toContainEqual(expect.objectContaining({group:'loss',policy}));
    expect(checks.every(a => !a.person)).toBe(true);
    expect(salesAttention(checks).get(id)?.group).toBe('loss');
  });

  it('shows an archived hold for a sale entered one day late without claiming a confirmed match',()=>{
    const checks = archived(emptyDoc(), queue(first,false,14));
    const held = checks.find(a => a.group === 'held');
    expect(held).toMatchObject({policy,date:day(14)});
    expect(held?.person).toBeNull();
    expect(salesAttention(checks).get(id)?.group).toBe('held');
  });

  it('keeps an older hold out even if a later run, name and ALP look like the new sale',()=>{
    expect(archived(emptyDoc(), queue(first,false,10))).toEqual([]);
  });

  it('keeps 520 unrelated historical policies searchable without adding 520 alerts',()=>{
    const doc=emptyDoc(), p=main(doc);
    const previous=requiredActions(p);
    doc.weekly={};
    for(let i=0;i<104;i++){
      const year=2024+Math.floor(i/52), week=String(i%52+1).padStart(2,'0');
      const run=new Date(Date.UTC(year,0,5+(i%52)*7)).toISOString().slice(0,10);
      const md=new Date(run+'T12:00Z').toLocaleString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
      doc.weekly['advance|'+year+'|'+week]={kind:'weeklyPreview',source:'advance',period:year+', Week '+week+', '+md,
        rows:Array.from({length:5},(_,j)=>({...row,policy:'OLD'+i+'P'+j,person:'EARLY, EXAMPLE',events:[
          post(20,-80000,{run,section:'Lost Business',type:'CAN'})]}))};
    }
    const data=withArchive(doc,{});
    expect(reviewedPolicies(data).trails).toHaveLength(520);
    expect(requiredActions(p,data)).toEqual(previous);
  });

  it('includes linked and uniquely possible archive checks and marks saved vs temporary evidence',()=>{
    const { payee: _id, ...held } = queue(first);
    const doc=linked();
    doc.weekly={'submit|2026|51':held};
    const saved=requiredActions(main(doc),withArchive(doc,{}));
    expect(saved).toContainEqual(expect.objectContaining({group:'held',person:id,source:'Saved weekly history'}));
    const current=requiredActions(main(doc),withArchive(doc,snapshots(queue(first))));
    expect(current).toContainEqual(expect.objectContaining({group:'held',source:'ICM review'}));
    const other=emptyDoc();other.weekly=doc.weekly;
    expect(requiredActions(main(other),withArchive(other,{}))).toContainEqual(
      expect.objectContaining({group:'held',possible:true,person:id,source:'Saved weekly history'}));
  });
});
