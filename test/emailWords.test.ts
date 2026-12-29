// My emails (George, 2026-12-21): each agent's own wording for the emails Dispatch sends. Made-up clients only.
import { describe, expect, it } from 'vitest';
import { buildFollowUp, type NoSaleEmail, type SaleEmail, type IntroEmail, type Signature } from '../src/email/followUp';
import { WORDS, cleanMyEmails, inlineHtml } from '../src/email/words';
import { formsBody } from '../src/forms/fill';
import { QFORMS } from '../src/forms/questionnaires';

const sig: Signature = { name: 'Pat Sample', title: 'Benefits Representative', phone: '555-555-0100', email: 'pat@example.com', npn: '123', site: 'ailife.com', photo: '' };
const sale: SaleEmail = { kind: 'sale', first: 'Jordan', to: 'jordan@example.com', when: 'today', opening: '', coverage: ['$25,000 whole life'], monthly: 61.94, draftDay: '12', trial: false, add: null, childKit: false, willKit: true };
const nosale: NoSaleEmail = { kind: 'nosale', first: 'Maria', to: 'maria@example.com', when: 'today', amount: 4000, group: 'SEIU 205', cert: 'link', signLink: 'https://example.com/s', childKit: false };

describe('my emails', () => {
  it('every piece has standard wording and only uses its own fields', () => {
    for (const w of WORDS) {
      expect(w.def.trim()).toBe(w.def);
      for (const m of w.def.matchAll(/\{(\w+)\}/g)) expect(w.fields).toContain(m[1]);
    }
  });
  // AIL's Freedom of Choice guide: "not a guarantee of payment of the benefits", "does not result in faster payment of the claim".
  it('Freedom of Choice: no promise of a fast or guaranteed payout, and an agent\'s own version still wins', () => {
    const foc = ['meeting.foc', 'meeting.focList', 'intro.permanentList', 'sale.details'].map(k => WORDS.find(w => w.key === k)!.def).join('\n');
    expect(foc).not.toMatch(/\d+\s*(?:[–-]|to)\s*\d+\s*hours?|business days|guaranteed payout|guarantees a payout|fast payout|right away|without delay/i);
    const meeting = { kind: 'meeting' as const, first: 'Pat', to: 'pat@example.com', opening: 'Good to meet you.', foc: true, termWhole: false, tiers: [], nextStep: '', signoff: '' };
    const std = buildFollowUp(meeting, sig, 0);
    expect(std.html).toContain('it does not guarantee payment and it does not make the claim pay faster');
    expect(std.html).not.toMatch(/fast payout/i);
    // a saved version is kept word for word, so an old promise stays until that agent changes it
    const own = buildFollowUp({ ...meeting, words: cleanMyEmails({ 'meeting.focList': '**My point:** paid in 24 to 72 hours' }) }, sig, 0);
    expect(own.html).toContain('<b>My point:</b> paid in 24 to 72 hours');
    expect(own.html).not.toContain('Working with the funeral home');
    expect(own.html).toContain('it does not guarantee payment');
  });
  it('keeps only real changes', () => {
    expect(cleanMyEmails({ 'sale.subject': 'Your Policy Summary & No-Cost Benefits', 'nosale.close': '  Call me! ', bogus: 'x', 'sale.intro': 5 })).toEqual({ 'nosale.close': 'Call me!' });
    expect(cleanMyEmails(null)).toEqual({});
  });
  it('escapes, fills fields, bold and italics, no stray spaces', () => {
    expect(inlineHtml('Hi {first} <b>x</b> **big** *soft*', { first: 'A&B' })).toBe('Hi A&amp;B &lt;b&gt;x&lt;/b&gt; <b>big</b> <i>soft</i>');
    expect(inlineHtml('In our meeting {when}, we talk', { when: '' })).toBe('In our meeting, we talk');
  });
  it("the agent's wording goes into the email; the rest stays standard", () => {
    const words = { 'sale.subject': 'Welcome aboard, {first}!', 'sale.intro': 'You are all set {when}.', 'sale.details': '- One\n- Two', 'sale.login': 'Log in here.\n\nCall me first.' };
    const b = buildFollowUp({ ...sale, words }, sig, 0);
    expect(b.subject).toBe('Welcome aboard, Jordan!');
    expect(b.html).toContain('You are all set today.');
    expect(b.html).toContain('<li style="margin:0 0 6px 0">One</li>');
    expect(b.html).not.toContain('Pays out to your beneficiary');
    expect(b.html).toContain('Call me first.<br><a href="https://myaccount.ailife.com/"');
    expect(b.html).toContain('complimentary will kit attached');
    const std = buildFollowUp(sale, sig, 0);
    expect(std.subject).toBe('Your Policy Summary & No-Cost Benefits');
    expect(std.html).toContain('Thanks for taking some time with me today! You made a great decision for your financial future.');
  });
  it('no-sale: signing link stays after the agent\'s certificate words', () => {
    const b = buildFollowUp({ ...nosale, words: { 'nosale.certLink': 'Sign it here please.', 'nosale.intro': 'Being with {group} gets you these:' } }, sig, 0);
    expect(b.html).toContain('Sign it here please.<br><a href="https://example.com/s"');
    expect(b.html).toContain('Thanks for taking some time with me today! Being with SEIU 205 gets you these:');
  });
  it('intro: {agent} and {when}', () => {
    const e: IntroEmail = { kind: 'intro', first: 'Lee', to: 'l@example.com', audience: 'trucker', group: '', when: '', guests: false, letter: false, signoff: '',
      words: { 'intro.hello': 'I am {agent}.', 'intro.close': 'See you {when}!' } };
    const b = buildFollowUp(e, sig, 0);
    expect(b.html).toContain('I am Pat Sample.'); expect(b.html).toContain('See you!');
  });
  it('questionnaire message', () => {
    const f = QFORMS.slice(0, 1);
    expect(formsBody(f, 'Jo Doe', '9', 0, 'America/New_York')).toContain('INSURED NAME: JO DOE\nPOLICY NUMBER: 9');
    expect(formsBody(f, 'Jo Doe', '9', 0, 'America/New_York', { 'forms.body': 'Hey team, {forms} for {name} ({policy}). - {agent}' }, 'Pat')).toMatch(/^Hey team, .+ for JO DOE \(9\)\. - Pat$/);
  });
});
