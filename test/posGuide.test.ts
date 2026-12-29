// The POS call guide: Part 6 of the handoff, with a made-up client.
import { describe, expect, it } from 'vitest';
import { behind, briefText, briefsFor, ceaseAge, gapOf, guideKind, guidePeople, notesFor, openingFor, priceFor, scriptFor, type BriefId, type Price } from '../src/pos/guide/guide';
import text from '../src/pos/guide/text.json';
import type { Contact } from '../src/rules/types';
import type { PosPolicy } from '../src/pos/policy';

const NOW = new Date(2026, 11, 29, 12).getTime();
type Over = { plans?: [string, number, string?][]; dob?: string; fields?: Record<string, string>; name?: string; num?: string };
const pol = (o: Over = {}) => ({
  policyNumber: o.num ?? 'T1', name: o.name ?? 'SAMPLE, DANA', first: '', last: '', age: '', gender: 'Female', dob: o.dob ?? '02/02/1987', owners: '', owner: '', payer: '',
  beneficiary: '', address: '', street: '', city: '', state: 'FL', zip: '', comments: '', requirements: '', alerts: [], phones: [], importedAt: NOW,
  plans: (o.plans ?? [['MWLRF', 20000], ['ADB', 100000, '02/57']]).map(([plan, coverage, cease]) => ({ plan, coverage, annPrem: 1, cease: cease ?? '', age: '' })),
  fields: { Stage: 'Active', StatusCode: 'Normal premium-paying policy', FormCode: 'Bank Draft', SpecialBilling: '30.00', MonthlyBilling: '32.40', DueDay: '03', Paidto: '01/03/2027', IssueDate: '06/01/2011', ...o.fields },
}) as unknown as PosPolicy;
const client = (...ps: PosPolicy[]) => ({ first: 'Dana', last: 'Sample', state: 'FL', city: '', notes: '', pos: { policies: ps } }) as unknown as Contact;
const dana = (o: Over = {}) => guidePeople(client(pol(o)), NOW)[0];
const price = (age: number, amount: number) => priceFor(age, 'F', false, amount) as Price;
const said = (p: ReturnType<typeof dana>, brief: BriefId = 'adb', st = {}) => scriptFor(p, brief, 'Alex', { cleared: false, picked: null, prices: [], ...st });
const line = (s: ReturnType<typeof said>, part: string) => s.lines.find(l => l.part === part)?.say;

describe('Dana, the handoff example', () => {
  it('reads the facts off the policy', () => {
    expect(dana()).toMatchObject({ first: 'Dana', sex: 'F', age: 39, nextAge: 40, birthdayIn: 35, years: 15, wl: 20000, adb: 100000, ceaseAge: 70, draftDay: '3rd', payment: 30, check: [], stop: null });
  });
  it('fits the ADB match and opening A, adding $80,000', () => {
    const p = dana();
    expect(briefsFor(p)).toEqual(['adb']);
    expect(gapOf(p)).toBe(80000);
    expect(openingFor(p, 'Alex')?.say).toBe('“Good news, Dana. You’ve been a member in good standing for 15 years, and you’re eligible to apply for the full legacy plan. You’re also about to enter a new age bracket. My job today is to get you approved for it and lock in your rate before you turn 40. It’s about a 15 minute call.”');
  });
  it('prices the options from the 2025 rate book', () => {
    expect([80000, 60000, 35000].map(a => price(39, a).monthly)).toEqual([114.6, 85.95, 57.7]);
    expect(price(39, 80000).nextAge).toBe(119);
    expect(price(50, 80000).monthly).toBe(195.07);
    expect(price(50, 55000)).toMatchObject({ monthly: 154.37, better: { amount: 60000, monthly: 146.3 } });
    expect(price(39, 80000).better).toBeUndefined();
  });
  it('always says the new total, and calls next morning only from $120', () => {
    const at = (amount: number, monthly: number) => said(dana(), 'adb', { picked: { amount, monthly }, prices: [monthly] });
    expect(line(at(80000, 114.6), 'Payment date')).toContain('Together it’s $144.60 a month');
    expect(line(at(60000, 85.95), 'Payment date')).toContain('$115.95');
    expect(line(at(35000, 57.7), 'Payment date')).toContain('$87.70');
    expect(line(at(80000, 114.6), 'Next-morning call')).toBeUndefined();
    expect(line(at(80000, 195.07), 'Next-morning call')).toContain('8:00');
    expect(line(at(80000, 114.6), 'They pick')).toContain('never have to revisit');
    expect(line(at(60000, 85.95), 'They pick')).toContain('add more later');
  });
  it('says approved only after the underwriting bot clears', () => {
    expect(JSON.stringify(said(dana()).lines)).not.toContain('shows you approved');
    expect(line(said(dana(), 'adb', { cleared: true }), 'After health')).toContain('our system shows you approved');
  });
  it('puts the client’s amounts in the brief instead of the example', () => {
    const p = dana({ plans: [['MWLRF', 15000], ['ADB', 50000, '02/52']] });
    const t = JSON.stringify([briefText('adb', p).slice(3), briefText('adbLong', p)]);
    expect(t).toContain('$50,000 − $15,000 = $35,000'); expect(t).toContain('it ends at 65'); expect(t).toContain('But I have $65,000'); expect(t).not.toMatch(/\$20,000|\$100,000 of|\b70\b/);
  });
});

describe('when something changes or is missing', () => {
  it('moves to the years opening after the birthday', () => {
    expect(openingFor(dana({ dob: '12/22/1986' }), 'Alex')?.id).toBe('years');
    expect(openingFor(dana({ dob: '12/22/1986', fields: { IssueDate: '06/01/2012' } }), 'Alex')?.id).toBe('legacy');
    expect(openingFor(dana({ plans: [['MWLRF', 20000]], dob: '12/22/1986', fields: { IssueDate: '06/01/2012' } }), 'Alex')?.id).toBe('plain');
  });
  it('counts a birthday 60 days out, not 61', () => {
    expect(dana({ dob: '02/27/1987' }).birthdayIn).toBe(60);
    expect(openingFor(dana({ dob: '02/27/1987' }), 'Alex')?.id).toBe('birthday');
    expect(openingFor(dana({ dob: '02/28/1987' }), 'Alex')?.id).toBe('years');
  });
  it('never says legacy plan without an accidental gap', () => {
    const p = dana({ plans: [['MWLRF', 20000]] });
    expect(openingFor(p, 'Alex')?.say).toMatch(/^“You’re 39, about to enter/);
    expect(JSON.stringify(said(p, 'inflation').lines)).not.toMatch(/legacy plan|never have to revisit/);
  });
  it('leaves the end age out and says to check when there is no cease date', () => {
    const s = said(dana({ plans: [['MWLRF', 20000], ['ADB', 100000]] }));
    expect(line(s, 'Temporary')).toContain('only due to an accident. Any questions');
    expect(s.ask.join(' ')).toContain('cease date');
    expect(JSON.stringify(s.lines)).not.toMatch(/\{\w+\}|\b70\b/);
  });
  it('picks no brief from a code that is not approved', () => {
    for (const code of ['WLR4FS', 'WLS3FN', 'WLSFN', 'WLR3FN', 'ZZZ9']) {
      const p = dana({ plans: [[code, 20000], ['ADB', 100000, '02/57']] });
      expect(p.check).toEqual([code]); expect(briefsFor(p)).toEqual([]); expect(openingFor(p, 'A')?.say).not.toContain('legacy');
    }
  });
  it('keeps Select Life on hold even with a saved classification', () => {
    const rule = (code: string) => new Map([[code, { code, kind: 'wl' as const, meaning: '', source: '' }]]);
    expect(guideKind('WLS3FN', rule('WLS3FN'))).toBe('check');
    expect(guideKind('WLR3FN', rule('WLR3FN'))).toBe('check');
  });
  it('gives nothing to say to someone who opted out', () => {
    const c = { ...client(pol()), optOut: { at: 1, nums: [] } } as unknown as Contact, p = guidePeople(c, NOW)[0];
    expect(p.stop?.why).toBe('optout'); expect(briefsFor(p)).toEqual([]); expect(said(p).lines).toEqual([]);
  });
  it('sorts out the policy first when it lapsed or payments are behind', () => {
    for (const fields of [{ Paidto: '10/03/2026' }, { StatusCode: 'Back premium due' }, { Stage: 'Lapsed', StatusCode: 'Lapsed' }] as Record<string, string>[]) {
      const p = dana({ fields }); expect(p.stop?.say, JSON.stringify(fields)).toBe('Sort out the policy first'); expect(briefsFor(p)).toEqual([]);
    }
    expect(behind(pol({ fields: { Paidto: '10/03/2026', StatusCode: 'Reduced paid-up' } }))).toBe(false);
  });
  it('splits whole life only at $30,000', () => {
    expect(briefsFor(dana({ plans: [['MWLRF', 29999]] }))).toEqual(['inflation']);
    expect(briefsFor(dana({ plans: [['MWLRF', 30000]] }))).toEqual(['paidup']);
    expect(briefsFor(dana({ plans: [['MWLRF', 30000]], fields: { StatusCode: 'Reduced paid-up' } }))).toEqual([]);
  });
  it('puts term first and skips health on a conversion', () => {
    const p = dana({ plans: [['MWLRF', 20000], ['NTRC10MN', 50000], ['ADB', 100000, '02/57']] });
    expect(briefsFor(p)).toEqual(['term', 'adb']);
    const s = said(p, 'term'); expect(line(s, 'Health')).toBeUndefined(); expect(JSON.stringify(s.lines)).toContain('You have $50,000 of term');
  });
  it('does not price a small amount at 60 or older', () => {
    expect(priceFor(62, 'F', false, 20000)).toMatchObject({ graded: true });
    expect(price(62, 35000).monthly).toBeGreaterThan(0);
  });
  it('reads each insured person on their own and names the others', () => {
    const [a, b] = guidePeople(client(pol(), pol({ num: 'T2', name: 'SAMPLE, LEE', plans: [['MWLRM', 10000]] })), NOW);
    expect(a.household).toEqual(['Lee']); expect(a.wl).toBe(20000); expect(b.adb).toBe(0); expect(briefsFor(b)).toEqual(['inflation']);
  });
  it('works out the age a line ends from month and year', () => {
    const dob = new Date(1987, 1, 2).getTime();
    expect([ceaseAge('02/57', dob), ceaseAge('', dob), ceaseAge('02/57', null)]).toEqual([70, null, null]);
  });
});

describe('the approved wording', () => {
  const all = JSON.stringify(text);
  it('keeps the 401(k) line and leaves cancer and held-back lines out', () => {
    expect(all).toContain('Essentially it works like a 401(k) with a death benefit attached.');
    expect(all).not.toMatch(/cancer|tax-free investment|\bsuggested\b/i);
  });
  it('keeps each note beside its line', () => {
    expect(notesFor('“Essentially it works like a 401(k) with a death benefit attached.”').join()).toContain('isn’t an actual 401(k)');
    expect(notesFor('“Once the cash value gets big enough, the interest it builds can make your monthly payment.”').join()).toContain('automatic premium loan');
    expect(notesFor('“our system shows you approved.”').join()).toContain('underwriting bot');
    expect(notesFor('you’re eligible to apply for the full legacy plan').join()).toContain('No health questions');
  });
});
