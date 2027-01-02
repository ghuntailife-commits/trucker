// Codex's review of the call guide on December 29, 2026 (T-045, G1 to G6), each finding reproduced with made-up clients.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PosGuide } from '../app/ui/posGuide';
import type { Decision } from '../src/pos/decisions';
import { briefText, briefsFor, cents, conversionOf, gapOf, guideKind, funeralLater, guidePeople, offersFor, openingFor, priceFor, scriptFor, type BriefId, type Person, type Price } from '../src/pos/guide/guide';
import { insuredBriefs, monthlyOf, type PosPolicy } from '../src/pos/policy';
import type { Contact } from '../src/rules/types';

const NOW = new Date(2026, 11, 29, 12).getTime();
type Over = { plans?: [string, number, string?, string?][]; dob?: string; age?: string; fields?: Record<string, string>; name?: string; num?: string; at?: number };
const pol = (o: Over = {}) => ({
  policyNumber: o.num ?? 'T1', name: o.name ?? 'SAMPLE, DANA', first: '', last: '', age: o.age ?? '', gender: 'Female', dob: o.dob ?? '02/02/1987', owners: '', owner: '', payer: '',
  beneficiary: '', address: '', street: '', city: '', state: 'FL', zip: '', comments: '', requirements: '', alerts: [], phones: [], importedAt: o.at ?? NOW,
  plans: (o.plans ?? [['MWLRF', 20000], ['ADB', 100000, '02/57']]).map(([plan, coverage, cease, age]) => ({ plan, coverage, annPrem: 10, cease: cease ?? '', age: age ?? '' })),
  fields: { Stage: 'Active', StatusCode: 'Normal premium-paying policy', FormCode: 'Bank Draft', SpecialBilling: '30.00', MonthlyBilling: '32.40', DueDay: '03', Paidto: '01/03/2027', IssueDate: '06/01/2011', ...o.fields },
}) as unknown as PosPolicy;
const client = (...ps: PosPolicy[]) => ({ id: 'h1', first: 'Dana', last: 'Sample', state: 'FL', city: '', notes: '', pos: { policies: ps } }) as unknown as Contact;
const dana = (o: Over = {}, rules?: Map<string, Decision>) => guidePeople(client(pol(o)), NOW, rules)[0];
const rule = (code: string, kind: Decision['kind'] = 'wl') => new Map<string, Decision>([[code, { code, kind, meaning: 'x', source: 'x' }]]);
const said = (p: Person, brief: BriefId = 'adb', st = {}) => scriptFor(p, brief, 'Alex', { cleared: false, picked: null, prices: [], ...st });
const words = (s: ReturnType<typeof said>) => s.lines.map(l => l.say).join('\n');
const line = (s: ReturnType<typeof said>, part: string) => s.lines.find(l => l.part === part)?.say;
const asks = (s: ReturnType<typeof said>) => s.ask.join('\n');
const pick = (amount: number, monthly = 114.6) => ({ picked: { amount, monthly }, prices: [monthly] });
const html = (c: Contact) => renderToStaticMarkup(createElement(PosGuide, { c, now: NOW, agent: 'Alex' }));

describe('G1 · examples stay out of the phone script', () => {
  it('never gives someone without term $100,000 of it', () => {
    const s = said(dana(), 'term');
    expect(words(s)).not.toMatch(/of term|no health questions|\$100,000|renews every|Gold moves/);
    expect(asks(s)).toMatch(/no term/i);
    expect(JSON.stringify(briefText('term', dana()))).toContain('$100,000 of term'); // still there to study
  });
  it('never uses the full-match close without a confirmed match', () => {
    for (const p of [dana({ plans: [['WLR3FN', 20000], ['ADB', 100000, '02/57']] }), dana({ plans: [['MWLRF', 20000]] }), dana({ plans: [['MWLRF', 50000], ['ADB', 50000, '02/57']] })]) {
      expect(gapOf(p)).toBeNull();
      for (const st of [{}, pick(80000)]) { const s = said(p, 'adb', st); expect(words(s)).not.toMatch(/never have to revisit|squared away for life expectancy/); expect(asks(s)).toMatch(/match isn’t confirmed/i); }
    }
  });
  it('leaves the full-match close out of Every call too', () => {
    expect(JSON.stringify(briefText('everyCall', dana()))).toContain('never have to revisit');
    const t = JSON.stringify(briefText('everyCall', dana({ plans: [['WLR3FN', 20000], ['ADB', 100000, '02/57']] }))); expect(t).not.toContain('never have to revisit'); expect(t).toContain('locked in for life');
  });
  it('says nothing about a temporary part, a waiver or an accidental benefit that isn’t on file', () => {
    expect(words(said(dana({ plans: [['MWLRF', 20000]] }), 'adb'))).not.toMatch(/two part|accidental/);
    const term = (plans: Over['plans']) => line(said(dana({ plans }), 'term'), 'What stays behind');
    expect(term([['NTRC10MN', 50000]])).toBeUndefined();
    expect(term([['NTRC10MN', 50000], ['ADB', 50000, '02/57']])).toMatch(/accidental benefit doesn’t move over/);
    expect(term([['NTRC10MN', 50000], ['ADB', 50000, '02/57'], ['WP', 0]])).toMatch(/accidental benefit and your waiver don’t/);
  });
  it('holds the paid-up and inflation claims until the whole life is confirmed', () => {
    const none = dana({ plans: [['ADB', 100000, '02/57']] });
    expect(words(said(none, 'paidup'))).not.toMatch(/stop paying|cash value/); expect(words(said(none, 'inflation'))).not.toMatch(/gap between what you have/);
    expect(words(said(dana({ fields: { StatusCode: 'Reduced paid-up' } }), 'paidup'))).not.toMatch(/payment is still there|stop paying at/);
    const s = said(dana({ plans: [['MWLRF', 40000]] }), 'paidup');
    expect(words(s)).toMatch(/reduced paid-up/); expect(JSON.stringify(s.lines)).toMatch(/automatic premium loan/); expect(JSON.stringify(s.lines)).toMatch(/AIL reviews the sale/);
  });
  it('keeps the full match working when it is confirmed', () => {
    expect(line(said(dana(), 'adb', pick(80000)), 'They pick')).toContain('never have to revisit');
    expect(words(said(dana()))).toContain('two part program');
    expect(words(said(dana()))).toContain('401(k)'); expect(words(said(dana({ plans: [['WLR3FN', 20000], ['ADB', 100000, '02/57']] })))).not.toContain('401(k)');
  });
});

describe('G2 · term renewals and conversions', () => {
  const t = (...plans: [string, number, string?][]) => dana({ plans });
  it('uses the renewal of the client’s own plan', () => {
    expect(line(said(t(['NTRC4FN', 35000]), 'term'), 'The price, renewable only')).toContain('every 4 years');
    expect(line(said(t(['NTRC10MN', 35000]), 'term'), 'The price, renewable only')).toContain('every 10 years');
    expect(JSON.stringify(briefText('term', t(['NTRC4FN', 35000])))).toContain('It renews every 4 years at');
    expect(JSON.stringify(briefText('term', t(['NTRC4FN', 35000])))).toContain('it still ends at 70');
  });
  it('leaves the renewal out when plans differ or it isn’t known', () => {
    for (const p of [t(['NTRC4FN', 35000], ['NTRC10MN', 50000]), dana({ plans: [['ZZTERM9', 35000]] }, rule('ZZTERM9', 'term'))]) {
      const s = said(p, 'term'); expect(words(s)).not.toMatch(/renews every/); expect(asks(s)).toMatch(/renew/);
    }
  });
  it('makes no conversion promise for a plan whose terms aren’t known', () => {
    const p = dana({ plans: [['ZZTERM9', 35000]] }, rule('ZZTERM9', 'term'));
    expect(p.term).toBe(35000); expect(words(said(p, 'term', pick(35000)))).not.toMatch(/no health questions|Gold moves/);
  });
  it('splits an amount above the term they have', () => {
    const p = t(['NTRC4FN', 35000]);
    expect(conversionOf(p, 80000)).toEqual({ moves: 35000, extra: 45000 }); expect(conversionOf(p, 35000)).toEqual({ moves: 35000, extra: 0 });
    const s = said(p, 'term', pick(80000));
    expect(words(s)).not.toMatch(/\$1\d\d\.\d\d a month|locked in for life/); expect(asks(s)).toMatch(/\$45,000.*health questions/);
  });
  it('drops a term line that ended, or whose time to convert has likely passed', () => {
    const over = t(['NTRC4FN', 35000, '02/22']); expect(over.term).toBe(0); expect(asks(said(over, 'term'))).toMatch(/02\/22/);
    const late = dana({ plans: [['NTRC10MN', 35000]], dob: '02/02/1962' }); expect(words(said(late, 'term'))).not.toMatch(/no health questions/); expect(asks(said(late, 'term'))).toMatch(/page 3 or 3A/i);
  });
  it('never adds a conversion to the old premium as if it were the new total', () => {
    const s = said(t(['NTRC4FN', 35000]), 'term', pick(35000, 57.7));
    expect(words(s)).not.toContain('Together it’s'); expect(asks(s)).toMatch(/comes off/);
    expect(words(s)).toContain('no health questions'); expect(line(s, 'They pick')).toContain('locked in');
  });
});

describe('G3 · underwriting clearance', () => {
  const every = (cleared?: boolean) => JSON.stringify(briefText('everyCall', dana(), cleared));
  it('keeps the approval line out of Every call until cleared', () => {
    expect(every()).not.toContain('shows you approved'); expect(every(false)).not.toContain('shows you approved');
    expect(every(true)).toContain('our system shows you approved'); expect(every(false)).toMatch(/underwriting bot/);
  });
  it('never makes the bot a condition for the rest of the script (George, 2026-12-29)', () => {
    const parts = (cleared: boolean) => said(dana(), 'adb', { cleared, ...pick(80000) }).lines.map(l => l.part).filter(x => x !== 'After health');
    expect(parts(false)).toEqual(parts(true)); expect(parts(false)).toEqual(expect.arrayContaining(['Options', 'Choose', 'They pick', 'Payment date']));
    expect(asks(said(dana()))).toMatch(/bot is optional/); expect(every(false)).toMatch(/Go on to the options/);
  });
  it('keeps it out of every view and brief until cleared', () => {
    for (const b of ['term', 'adb', 'inflation', 'paidup', 'full', 'adbLong', 'everyObjections'] as const) expect(JSON.stringify(briefText(b, dana()))).not.toContain('shows you approved');
    for (const b of ['term', 'adb', 'inflation', 'paidup', 'full'] as const) expect(words(said(dana(), b))).not.toContain('shows you approved');
    expect(html(client(pol()))).not.toContain('shows you approved');
  });
});

describe('G4 · accidental and graded benefits', () => {
  it('leaves an ended accidental rider out until it is confirmed', () => {
    for (const cease of ['02/22', '12/26', '02/2022']) {
      const p = dana({ plans: [['MWLRF', 20000], ['ADB', 100000, cease]] });
      expect(p.adb, cease).toBe(0); expect(gapOf(p)).toBeNull(); expect(briefsFor(p)).toEqual([]);
      expect(openingFor(p, 'A')?.say).not.toMatch(/legacy|eligible/); expect(words(said(p))).not.toMatch(/expires at|accidental/); expect(asks(said(p))).toContain(cease);
    }
  });
  it('treats a cease date that can’t be right the same way, and a missing one as unknown', () => {
    for (const cease of ['13/40', '02/99', 'N/A']) expect(gapOf(dana({ plans: [['MWLRF', 20000], ['ADB', 100000, cease]] })), cease).toBeNull();
    const p = dana({ plans: [['MWLRF', 20000], ['ADB', 100000]] });
    expect(gapOf(p)).toBe(80000); expect(words(said(p))).not.toContain('expires at'); expect(asks(said(p))).toContain('cease date');
  });
  it('counts only the rider still running, and gives no age when two end at different times', () => {
    expect(dana({ plans: [['MWLRF', 20000], ['ADB', 100000, '02/22'], ['ADB', 50000, '02/57']] })).toMatchObject({ adb: 50000, ceaseAge: 70 });
    const p = dana({ plans: [['MWLRF', 20000], ['ADB', 50000, '02/52'], ['ADB', 50000, '02/57']] }); expect(p.ceaseAge).toBeNull(); expect(words(said(p))).not.toContain('expires at');
  });
  const graded = (issue: string, plans: Over['plans'] = [['SRGWL4FN', 20000], ['ADB', 100000, '02/57']]) => said(dana({ plans, fields: { IssueDate: issue } }));
  it('gives the graded schedule in the first three years', () => {
    for (const [issue, n] of [['06/01/2026', 1], ['06/01/2025', 2], ['06/01/2024', 3]] as const) {
      const say = line(graded(issue), 'Permanent')!;
      expect(say, issue).toMatch(/25 percent in year 1, 50 in year 2, 75 in year 3 and all of it from year 4/); expect(say).toContain(`in year ${n} now`); expect(say).not.toMatch(/no matter how or when/);
    }
    expect(line(graded(''), 'Permanent')).not.toMatch(/no matter|in year \d now/);
    expect(line(graded('06/01/2023'), 'Permanent')).toContain('pays no matter how or when');
  });
  it('doesn’t say a senior plan pays in full while AIL’s sources disagree on it', () => {
    const s = graded('06/01/2026', [['SRWLFN', 20000], ['ADB', 100000, '02/57']]); expect(line(s, 'Permanent')).toMatch(/\$20,000\. It also builds/); expect(asks(s)).toMatch(/whether the senior plan is graded/);
  });
  it('doesn’t assume an accidental rider with no date still runs at 70', () => {
    expect(gapOf(dana({ dob: '02/02/1956', plans: [['MWLRF', 20000], ['ADB', 100000]] }))).toBeNull();
  });
  it('says which part is graded, and leaves ordinary whole life alone', () => {
    expect(line(graded('06/01/2026', [['MWLRF', 10000], ['SRGWL4FN', 20000], ['ADB', 100000, '02/57']]), 'Permanent')).toMatch(/\$30,000.*\$20,000 of it is a graded plan/);
    expect(line(said(dana()), 'Permanent')).toBe('“Now write down permanent. That’s your whole life, $20,000. It pays no matter how or when you pass away, as long as the policy is in force. It also builds cash value.”');
  });
  it('doesn’t promise the full amount in the brief either', () => {
    const p = dana({ plans: [['SRGWL4FN', 20000], ['ADB', 100000, '02/57']], fields: { IssueDate: '06/01/2026' } });
    expect(JSON.stringify([briefText('adb', p), briefText('adbLong', p)])).not.toMatch(/your family would get \$20,000\.|policy in force\. It also builds|pays no matter when/);
    expect(JSON.stringify(briefText('adb', p))).toContain('Yours is a graded plan');
  });
});

describe('G5 · minors', () => {
  const quiet = (p: Person) => { expect(p.stop?.why).toBe('minor'); expect(p.stop?.say).toMatch(/owner/); expect(said(p).lines).toEqual([]); expect(briefsFor(p)).toEqual([]); };
  it('goes to the owner when only the banner shows 14', () => {
    const p = dana({ dob: '', age: '14' }); quiet(p); expect(p.age).toBeNull(); expect(html(client(pol({ dob: '', age: '14' })))).not.toContain('Pen and paper');
  });
  it('goes to the owner when the evidence disagrees and any of it says under 18', () => {
    quiet(dana({ age: '14' })); quiet(dana({ dob: '02/02/2012', age: '40' })); quiet(dana({ dob: '02/02/2012' }));
    quiet(guidePeople(client(pol({ dob: '' }), pol({ num: 'T2', dob: '', age: '14' })), NOW)[0]);
    quiet(guidePeople(client(pol({ dob: '' }), pol({ num: 'T2', dob: '02/02/2012' })), NOW)[0]);
  });
  it('uses the age and date a policy was issued when nothing else is on file', () => {
    quiet(dana({ dob: '', plans: [['MWLRF', 20000, '', '12']], fields: { IssueDate: '06/01/2024' } }));
    expect(dana({ dob: '', plans: [['MWLRF', 20000, '', '12']], fields: { IssueDate: '06/01/2011' } }).stop).toBeNull();
  });
  it('lets an adult through without making up an age', () => {
    expect(dana({ dob: '', age: '39' })).toMatchObject({ stop: null, age: null, birthdayIn: null }); expect(asks(said(dana({ dob: '', age: '39' })))).toContain('date of birth');
    expect(dana({ dob: '', age: '' })).toMatchObject({ stop: null, age: null });
    expect(dana({ age: '39' })).toMatchObject({ stop: null, age: 39 });
    expect(dana({ dob: '12/20/2008', age: '17', at: NOW - 20 * 86_400_000 })).toMatchObject({ stop: null, age: 18 }); // birthday since the import
    expect(dana({ dob: '', age: '17', at: new Date(2024, 0, 1).getTime() }).stop).toBeNull();
  });
  it('asks when adult ages disagree or the date can’t be right', () => {
    for (const o of [{ age: '55' }, { dob: '02/31/1987' }, { dob: '02/02/2031' }]) { const p = dana(o); expect(p, JSON.stringify(o)).toMatchObject({ stop: null, age: null }); expect(asks(said(p))).toContain('date of birth'); }
  });
});

describe('G6 · payment totals', () => {
  const pay = (fields: Record<string, string>) => dana({ fields });
  const total = (p: Person) => line(said(p, 'adb', pick(80000)), 'Payment date');
  it('never speaks a total built on an estimate', () => {
    for (const f of [{ SpecialBilling: '-12.50', MonthlyBilling: '', AnnualBilling: '120.00' }, { SpecialBilling: '', MonthlyBilling: '', AnnualBilling: '' }, { SpecialBilling: '', MonthlyBilling: '-54.38' }] as Record<string, string>[]) {
      const p = pay(f); expect(p.payment, JSON.stringify(f)).toBeNull(); expect(total(p)).toBeUndefined(); expect(asks(said(p, 'adb', pick(80000)))).toMatch(/what they pay now/i);
    }
    const p = pay({ SpecialBilling: '-12.50', MonthlyBilling: '', AnnualBilling: '120.00' });
    expect(monthlyOf(pol({ fields: { SpecialBilling: '-12.50', MonthlyBilling: '', AnnualBilling: '120.00' } }))).toBe(10); expect(p.estimate).toBe(10);
  });
  it('needs every policy known before giving a household member’s total', () => {
    const p = guidePeople(client(pol(), pol({ num: 'T2', fields: { SpecialBilling: '', MonthlyBilling: '', AnnualBilling: '120.00' } })), NOW)[0];
    expect(p.payment).toBeNull(); expect(p.estimate).toBe(40);
  });
  it('keeps the credit fallback from #87', () => {
    for (const credit of ['-12.50', '-$12.50', '($12.50)']) {
      const f = { SpecialBilling: credit, MonthlyBilling: '54.38' };
      expect(monthlyOf(pol({ fields: f })), credit).toBe(54.38); expect(insuredBriefs(client(pol({ fields: f })), NOW)[0].monthly).toBe(54.38);
      expect(pay(f).payment).toBe(54.38); expect(total(pay(f))).toContain(cents(168.98));
    }
    expect(total(dana())).toContain('$144.60');
  });
});

describe('the other safeguards', () => {
  it('keeps unapproved numbered codes on Check this plan, saved rule or not', () => {
    for (const c of ['WLR3FN', 'WLR4FS', 'WLS3FN', 'WLSFN', 'B2000', 'SRGWL3MN', 'NWLR4MN']) for (const k of ['wl', 'term', 'adb', 'exclude'] as const) expect(guideKind(c, rule(c, k)), `${c} ${k}`).toBe('check');
    expect(guideKind('SRGWL4FN')).toBe('wl'); expect(guideKind('NTRC4FN')).toBe('term'); expect(guideKind('ZZZ9', rule('ZZZ9'))).toBe('wl');
  });
  it('never turns AD&D into an accidental death rider', () => {
    expect(guideKind('AD&D')).toBe('other'); expect(guideKind('AD&D', rule('AD&D', 'adb'))).toBe('other'); expect(guideKind('ADB')).toBe('adb');
    expect(briefsFor(dana({ plans: [['MWLRF', 20000], ['AD&D', 100000]] }))).toEqual([]);
  });
  it('says so when every number is on Do Not Call, and keeps the script', () => {
    const c = (stop: string[], more = {}) => ({ ...client(), pos: { policies: [{ ...pol(), home: '9045550111', mobile: '9045550122' }], stop }, ...more }) as unknown as Contact;
    const all = c(['9045550111', '9045550122']), p = guidePeople(all, NOW)[0];
    expect(p.stop).toBeNull(); expect(p.blocked).toMatch(/Do Not Call and stays blocked/); expect(briefsFor(p)).toEqual(['adb']);
    expect(html(all)).toContain('stays blocked in Dispatch'); expect(html(all)).toContain('Pen and paper');
    expect(guidePeople(c(['9045550111']), NOW)[0].blocked).toBeNull();
    const out = c(['9045550111', '9045550122'], { optOut: { at: 1, nums: [] } }); expect(guidePeople(out, NOW)[0].stop?.why).toBe('optout'); expect(html(out)).not.toContain('Pen and paper'); // the client's own opt-out still stops it
  });
  it('leaves the next-morning call out of a term conversion only', () => {
    const term = dana({ plans: [['NTRC10MN', 100000]] });
    expect(line(said(term, 'term', pick(100000, 195)), 'Next-morning call')).toBeUndefined(); expect(line(said(term, 'term', { prices: [195] }), 'Next-morning call')).toBeUndefined();
    expect(line(said(dana(), 'adb', pick(80000, 195)), 'Next-morning call')).toContain('8:00'); expect(line(said(dana(), 'adb', pick(80000, 119.99)), 'Next-morning call')).toBeUndefined();
    expect(JSON.stringify(briefText('everyCall', dana()))).toContain('A term conversion doesn’t need this call.');
  });
  describe('a client with a graded plan (George, 2026-12-29)', () => {
    const rae = (o: Over = {}) => dana({ dob: '02/02/1957', plans: [['SRGWLFN', 10000]], fields: { IssueDate: '06/01/2026' }, ...o });
    it('gets the inflation brief, never the match on its own', () => {
      for (const p of [rae(), rae({ fields: { IssueDate: '06/01/2020' } }), rae({ dob: '02/02/1963', plans: [['SRGWLFN', 10000], ['ADB', 100000, '02/33']] }), rae({ plans: [['SRGWLFN', 10000], ['ADB', 100000, '02/22']] }), rae({ plans: [['SRGWLFN', 10000], ['MWLRF', 40000]] })]) {
        expect(briefsFor(p)).toEqual(['inflation']); expect(openingFor(p, 'A')?.say).not.toMatch(/legacy/);
      }
      expect(briefsFor(rae({ dob: '02/02/2012' }))).toEqual([]); // a stop still wins
    });
    const f = { funeral: 15000 };
    it('says the four steps with the local price and their own amount', () => {
      const s = said(rae(), 'inflation', f);
      expect(s.lines.map(l => l.part).slice(4, 8)).toEqual(['Motive', 'Look ahead', 'Show the gap', 'Bring it back to family']);
      expect(line(s, 'Look ahead')).toMatch(/\$15,000 today would be about \$26,600 in 20 years/); expect(s.lines.find(l => l.part === 'Look ahead')!.notes.join()).toContain('not a promise');
      expect(line(s, 'Show the gap')).toBe('“You have $10,000 now, so your family would be about $16,600 short.”'); expect(offersFor(rae(), 15000)).toEqual([16000, 10000, 5000]);
      expect([10000, 20000].map(funeralLater)).toEqual([17700, 35400]); // the brief's own table
      expect(JSON.stringify(briefText('inflation', rae(), false, 15000))).toContain('$16,600 short');
    });
    it('never fills in a funeral price the agent didn’t give', () => {
      const s = said(rae(), 'inflation'); expect(words(s)).not.toMatch(/\$|short/); expect(asks(s)).toMatch(/what a funeral costs locally/); expect(offersFor(rae())).toEqual([]);
      expect(JSON.stringify(briefText('inflation', rae()))).toContain('A funeral that costs $___ today would be about $___');
    });
    it('mentions an accidental rider that still runs, and leaves out what isn’t known', () => {
      expect(line(said(rae({ dob: '02/02/1963', plans: [['SRGWLFN', 10000], ['ADB', 100000, '02/33']] }), 'inflation', f), 'Accidental')).toMatch(/only pays for an accident, and it ends at 70/);
      expect(line(said(rae(), 'inflation', f), 'Accidental')).toBeUndefined();
      expect(line(said(rae({ plans: [['SRGWLFN', 10000], ['WLR3FN', 5000]] }), 'inflation', f), 'Show the gap')).toBeUndefined();
      const big = rae({ plans: [['SRGWLFN', 30000]] }); expect(line(said(big, 'inflation', f), 'Show the gap')).toBeUndefined(); expect(offersFor(big, 15000)).toEqual([]); expect(asks(said(big, 'inflation', f))).toMatch(/already covers/);
    });
    it('gives the graded schedule before they choose, and AIL’s limits in fine print', () => {
      const parts = said(rae(), 'inflation', f).lines.map(l => l.part); expect(parts.indexOf('If it’s graded')).toBe(parts.indexOf('Choose') - 1);
      expect(line(said(rae(), 'inflation', { ...f, ...pick(40000) }), 'If it’s graded')).toBeUndefined(); expect(line(said(dana({ plans: [['MWLRF', 20000]] }), 'inflation'), 'If it’s graded')).toBeUndefined();
      const h = html(client(pol({ dob: '02/02/1957', plans: [['SRGWLFN', 10000]] })));
      expect(h.lastIndexOf('for you to weigh')).toBeGreaterThan(h.lastIndexOf('Who in your family')); expect(html(client(pol()))).not.toContain('for you to weigh');
    });
    it('leaves the ordinary inflation brief as it was', () => {
      const p = dana({ plans: [['MWLRF', 20000]] }); expect(said(p, 'inflation').lines.map(l => l.part)).toContain('Look back'); expect(offersFor(p)).toEqual([]);
    });
  });
  it('prices and opens as before', () => {
    expect((priceFor(39, 'F', false, 80000) as Price).monthly).toBe(114.6); expect(openingFor(dana(), 'Alex')?.id).toBe('birthday'); expect(briefsFor(dana())).toEqual(['adb']);
  });
});
