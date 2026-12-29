// George (2026-12-29): "Leave the emails as they are and allow them to be fully edited." Made-up clients only.
import { describe, expect, it } from 'vitest';
import { buildFollowUp, type FollowUp, type SaleCert, type Signature } from '../src/email/followUp';
import { LEFT_OUT, WORDS, canLeaveOut, cleanMyEmails, inlineHtml, type MyEmails } from '../src/email/words';

const sig: Signature = { name: 'Pat Sample', title: 'Benefits Representative', phone: '555-555-0100', email: 'pat@example.com', npn: '123', site: 'ailife.com', photo: '' };
const b = { first: 'Jordan', to: 'jordan@example.com' };
/** every kind of email, in every combination that changes its wording */
const emails: FollowUp[] = [
  ...[false, true].flatMap(trial => [null, false, true].flatMap(sp => ([null, 'blank', 'attach', 'link', 'later'] as (SaleCert | null)[]).flatMap(cert => ['', 'Local 100'].map(group => ({
    kind: 'sale' as const, ...b, when: 'today' as const, opening: '', coverage: ['$25,000 whole life'], monthly: 61.94, draftDay: '12', startMonth: group ? 'January' : '', trial,
    spouse: sp === null ? null : { first: 'Sam', coverage: ['$15,000 whole life'], monthly: 45, trial: sp }, add: cert ? { amount: 4000, group, cert, signLink: 'https://example.com/sign?a=1&b=2' } : null, childKit: !!group, willKit: !group }))))),
  ...(['blank', 'attach', 'digital', 'link'] as const).map(cert => ({ kind: 'nosale' as const, ...b, when: 'today' as const, amount: 4000, group: '', cert, signLink: 'https://example.com/sign', childKit: true })),
  ...[true, false].map(on => ({ kind: 'meeting' as const, ...b, opening: 'Good to meet you.', foc: on, termWhole: on, nextStep: '', signoff: '',
    tiers: on ? [{ name: 'Gold', whole: 25000, extra: 1000, extraKind: 'adb' as const, monthly: 60 }, { name: '', whole: 25000, extra: 1000, extraKind: 'term' as const, monthly: 50 }, { name: 'Bronze', whole: 25000, extra: 0, extraKind: 'adb' as const, monthly: 40 }] : [] })),
  ...(['union', 'trucker'] as const).map(audience => ({ kind: 'intro' as const, ...b, audience, group: '', when: 'on Thursday at 6pm', guests: true, letter: true, signoff: '' })),
];
const all = (words?: MyEmails, kind?: string) => emails.filter(e => !kind || e.kind === kind).map(e => buildFollowUp({ ...e, words }, sig, 0));
const body = (html: string) => html.split('<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tbody><tr>')[0];

describe('every part of the client emails can be changed', { timeout: 60_000 }, () => {
  it('no wording is left outside My emails', () => {
    // give every piece a mark instead of its words: only the link address and what the agent typed in can remain
    const words = Object.fromEntries(WORDS.map(w => [w.key, `Mark ${w.key.replace('.', '_')}`]));
    const typed = /Mark [\w.]+|\$25,000 whole life|\$15,000 whole life|Good to meet you\.|Have a wonderful day,|Gold|Bronze|Option 2|\$(60|50|40)\b|✓/g;
    for (const out of all(words)) expect(body(out.html).replace(/<[^>]+>/g, ' ').replace(/&#10003;/g, '✓').replace(/&nbsp;/g, ' ').replace(typed, '').trim()).toBe('');
  });
  it('every piece is used, and changing it changes an email', () => {
    for (const w of WORDS) if (w.email !== 'forms') expect([w.key, JSON.stringify(all({ [w.key]: 'Something else' }, w.email)) !== JSON.stringify(all(undefined, w.email))]).toEqual([w.key, true]);
  });
  it('any piece can be left out, with no gap behind; subjects and the signing link stay', () => {
    for (const w of WORDS) if (w.email !== 'forms') {
      const outs = all(cleanMyEmails({ [w.key]: LEFT_OUT }), w.email);
      for (const o of outs) { expect(o.html).not.toContain(LEFT_OUT); expect(o.html).not.toMatch(/<p [^>]*><\/p>|<ul [^>]*><\/ul>|<li [^>]*><\/li>/); expect(o.subject).not.toBe('Following up'); }
      if (!canLeaveOut(w)) expect(outs).toEqual(all(undefined, w.email));
    }
    const none = Object.fromEntries(WORDS.map(w => [w.key, LEFT_OUT]));
    const link = emails.findIndex(e => e.kind === 'nosale' && e.cert === 'link');
    expect(all(none)[link].html).toContain('<a href="https://example.com/sign"');
    expect(cleanMyEmails(none)).not.toHaveProperty(['nosale.subject']);
  });
  it('links: https only, escaped, and their address is in the plain text', () => {
    expect(inlineHtml('See [my *site*](https://example.com/a*b?x=1&y=2) *now*', {})).toBe('See <a href="https://example.com/a*b?x=1&amp;y=2" style="color:#00558C">my *site*</a> <i>now</i>');
    expect(inlineHtml('[x](javascript:alert(1)) [y](https://a.com/"onclick=x)', {})).not.toMatch(/"onclick|href="javascript/);
    expect(buildFollowUp({ ...emails.find(e => e.kind === 'nosale')!, words: { 'nosale.more': '[My page](https://example.com/me)' } }, sig, 0).text).toContain('My page: https://example.com/me');
  });
  // Codex review of PR #90, F3
  it.each(['sale', 'nosale'] as const)('%s: the client\'s own link is the only place the signing words lead', kind => {
    const client = 'https://example.com/sign?a=1&b=2';
    for (const trial of [false, true]) for (const [label, words, html = words] of [
      ['[Sign here](https://example.org/other)', 'Sign here'],
      ['**Sign** [right *here*](https://example.org/other), {first}', 'Sign right here, Jordan', '<b>Sign</b> right <i>here</i>, Jordan'],
      ['Sign at https://example.org/other', 'Sign at'], ['Sign now www.example.org/x', 'Sign now'], ['Sign at example.org/other', 'Sign at'], ['Sign at example.org', 'Sign at'],
      ['https://example.org/other', 'Sign your AD&D certificate here', 'Sign your AD&amp;D certificate here'],
      ['[](https://example.org/other)', 'Sign your AD&D certificate here', 'Sign your AD&amp;D certificate here'],
      ['Please sign, {first}!', 'Please sign, Jordan!'], ['<a href="https://example.org/other">Sign</a>', '', ''],
    ]) {
      const e: FollowUp = kind === 'sale'
        ? { kind, ...b, when: 'today', opening: '', coverage: ['$25,000 whole life'], monthly: 60, draftDay: '12', trial, add: { amount: 4000, group: '', cert: 'link', signLink: client }, childKit: false, willKit: false }
        : { kind, ...b, when: 'today', amount: 4000, group: '', cert: 'link', signLink: client, childKit: false };
      const o = buildFollowUp({ ...e, words: cleanMyEmails({ [`${kind}.signLabel`]: label }) }, sig, 0);
      const signing = [...o.html.matchAll(/<a href="([^"]*)" style="color:#00558C;font-weight:bold">([\s\S]*?)<\/a>/g)];
      expect(signing).toHaveLength(1);
      expect(signing[0][1]).toBe('https://example.com/sign?a=1&amp;b=2');
      expect(signing[0][2]).not.toMatch(/<a|example\.org\/|https?:/); expect(signing[0][2]).not.toBe('');
      if (words) { expect(signing[0][2]).toBe(html); expect(o.text).toContain(`${words}: ${client}\n`); }
      expect(o.html).not.toContain('href="https://example.org'); expect(o.text).not.toContain('example.org');
    }
  });
  it("wording saved before this change still works", () => {
    const words = cleanMyEmails({ 'sale.intro': 'All set {when}.', 'sale.login': 'Log in here.' });
    const o = buildFollowUp({ ...emails[0], words } as FollowUp, sig, 0);
    expect(o.html).toContain('All set today.'); expect(o.html).toContain('Log in here.<br><a href="https://myaccount.ailife.com/" style="color:#00558C">https://myaccount.ailife.com/</a>');
  });
});
