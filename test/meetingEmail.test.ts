import { describe, expect, it } from 'vitest';
import { buildFollowUp, emailProblems, tierLine, type MeetingEmail, type Signature } from '../src/email/followUp';
import { cleanOpening, nothingToGoOn, openingInput } from '../src/email/opening';
import { nextStepFor, signoffFor } from '../app/ui/meetingEmail';

const sig: Signature = { name: 'Test Agent', title: 'Benefits Representative', phone: '555-010-0000', email: 'agent@example.com', npn: '1', site: 'ailife.com', photo: '' };
const base: MeetingEmail = { kind: 'meeting', first: 'Pat', to: 'pat@example.com', opening: 'It was great meeting with you earlier! Take the time you need.', foc: true, termWhole: true,
  tiers: [{ name: 'Gold', whole: 225000, extra: 200000, extraKind: 'adb', monthly: 162 }, { name: 'Silver', whole: 30000, extra: 150000, extraKind: 'term', monthly: 50 }, { name: 'Bronze', whole: 0, extra: 0, extraKind: 'adb', monthly: 0 }],
  nextStep: 'I will call you at 3pm on Friday.', signoff: 'Have a wonderful weekend,' };
const NOON = Date.parse('2026-11-27T17:00:00Z');   // Friday 12 PM ET

describe('meeting overview email', () => {
  it('builds the sections George sends, with the coverage options', () => {
    const b = buildFollowUp(base, sig, NOON);
    expect(b.subject).toBe('Meeting Key Points & Coverage Amounts');
    expect(b.html).toContain('Good Afternoon Pat,');
    expect(b.html).toContain('Take the time you need. Below is a summary of our discussion:');
    expect(b.html).toContain('Freedom of Choice Certificate');
    expect(b.html).toContain('Term vs. Whole Life');
    expect(b.html).toContain('$225,000 of Whole Life Coverage, $200,000 ADB ($425,000 if accidental death)');
    expect(b.html).toContain('$150,000 temporary (term) coverage');
    expect(b.html).not.toContain('Bronze');          // a blank option is left out
    expect(b.html).toContain('Have a wonderful weekend,');
    expect(b.attachments).toEqual([]);
    expect(b.text).toContain('Test Agent');
  });
  it('drops the coverage box and sections when turned off', () => {
    const b = buildFollowUp({ ...base, tiers: [], foc: false, termWhole: false, nextStep: '' }, sig, NOON);
    expect(b.subject).toBe('Meeting Overview & Key Points');
    expect(b.html).not.toContain('Coverage Options');
    expect(b.html).not.toContain('Freedom of Choice');
    expect(b.html).toContain('100% member-owned');
  });
  it('does not repeat "Below is a summary" when the opening has it', () => {
    const b = buildFollowUp({ ...base, opening: 'Great meeting you tonight. Below is a summary of our discussion:' }, sig, NOON);
    expect(b.html.match(/Below is a summary/g)).toHaveLength(1);
  });
  it('asks for an opening and a complete option', () => {
    expect(emailProblems({ ...base, opening: '' }, { hasUpload: false })).toContain('an opening paragraph');
    expect(emailProblems({ ...base, tiers: [{ name: 'Gold', whole: 50000, extra: 0, extraKind: 'adb', monthly: 0 }] }, { hasUpload: false })).toEqual(['the Gold amount and monthly price']);
    expect(emailProblems(base, { hasUpload: false })).toEqual([]);
  });
  it('writes tier lines', () => {
    expect(tierLine({ name: 'x', whole: 20000, extra: 0, extraKind: 'adb', monthly: 33 })).toBe('$20,000 of Whole Life Coverage');
  });
});

describe('opening paragraph helpers', () => {
  it('cleans what Claude adds', () => {
    expect(cleanOpening('"Good evening Pat,\nIt was great meeting you. Below is a summary of our discussion:"')).toBe('It was great meeting you.');
  });
  it('knows when there is nothing to go on', () => {
    expect(nothingToGoOn({ notes: [], contactText: '', hint: '' })).toBe(true);
    expect(nothingToGoOn({ notes: [], contactText: '', hint: 'wants to ask his wife' })).toBe(false);
    expect(nothingToGoOn({ notes: [{ at: 1, source: 'meet', note: 'Talked about kids' }], contactText: '', hint: '' })).toBe(false);
  });
  it('puts the newest notes first', () => {
    const s = openingInput({ first: 'Pat', hint: '', contactText: '', notes: [{ at: NOON - 864e5, source: 'call', note: 'older' }, { at: NOON, source: 'meet', note: 'newer' }] });
    expect(s.indexOf('newer')).toBeLessThan(s.indexOf('older'));
    expect(s).toContain('Google Meet presentation');
  });
});

describe('next step and sign-off', () => {
  it('reads the booked time', () => {
    expect(nextStepFor(Date.parse('2026-11-30T20:00:00Z'), NOON)).toBe('I will call you at 3pm on Monday to complete the application with you at a level that is comfortable for you, so we can see if you can get approved.');
    expect(nextStepFor(Date.parse('2026-11-27T22:30:00Z'), NOON)).toContain('at 5:30pm today');
    expect(nextStepFor(null, NOON)).toBe('');
  });
  it('says weekend on Friday', () => {
    expect(signoffFor(NOON)).toBe('Have a wonderful weekend,');
    expect(signoffFor(Date.parse('2026-11-24T23:00:00Z'))).toBe('Have a wonderful evening,');
  });
});

describe('tailored openings on the other emails', () => {
  const ns = { kind: 'nosale' as const, first: 'Pat', to: 'pat@example.com', when: 'today' as const, amount: 4000, group: '', cert: 'blank' as const, childKit: false };
  it('no-cost benefits email uses Claude\'s opening when there is one', () => {
    expect(buildFollowUp({ ...ns, opening: 'It was great meeting with you and hearing about your new job.' }, sig, NOON).html).toContain('It was great meeting with you and hearing about your new job. As a member in good standing');
    expect(buildFollowUp(ns, sig, NOON).html).toContain('Thanks for taking some time with me today! As a member');
  });
});
