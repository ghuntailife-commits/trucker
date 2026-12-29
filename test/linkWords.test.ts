// The signing words can't show or open any address but the client's own (Codex review of PR #90, F3). Made-up clients only.
import { describe, expect, it } from 'vitest';
import { buildFollowUp, type FollowUp, type Signature } from '../src/email/followUp';
import { cleanMyEmails } from '../src/email/words';

const sig: Signature = { name: 'Pat Sample', title: 'Benefits Representative', phone: '555-555-0100', email: 'pat@example.com', npn: '123', site: 'ailife.com', photo: '' };
const client = 'https://example.com/sign?a=1&b=2', std = 'Sign your AD&D certificate here';
type Kind = 'sale' | 'nosale';
function signing(kind: Kind, label: string, first = 'Jordan') {
  const b = { first, to: 'jordan@example.com', when: 'today' as const };
  const e: FollowUp = kind === 'sale'
    ? { kind, ...b, opening: '', coverage: ['$25,000 whole life'], monthly: 60, draftDay: '12', trial: false, add: { amount: 4000, group: '', cert: 'link', signLink: client }, childKit: false, willKit: false }
    : { kind, ...b, amount: 4000, group: '', cert: 'link', signLink: client, childKit: false };
  const o = buildFollowUp({ ...e, words: cleanMyEmails({ [`${kind}.signLabel`]: label }) }, sig, 0);
  const links = [...o.html.matchAll(/<a href="([^"]*)" style="color:#00558C;font-weight:bold">([\s\S]*?)<\/a>/g)];
  expect(links).toHaveLength(1); expect(links[0][1]).toBe('https://example.com/sign?a=1&amp;b=2'); expect(links[0][2]).not.toContain('<a');
  const before = o.text.split(`: ${client}\n`); expect(before).toHaveLength(2);
  return { html: links[0][2], text: o.text, plain: (n: number) => before[0].split('\n').slice(-n).join('\n') };
}
const seen = (h: string) => h.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const check = (kind: Kind, label: string, words: string, first?: string) => {
  const s = signing(kind, label, first);
  expect([label, seen(s.html)]).toEqual([label, words]); expect([label, s.plain(words.split('\n').length)]).toEqual([label, words]);
  return s;
};

describe.each(['sale', 'nosale'] as const)('%s signing words', kind => {
  it.each([
    'example.life', 'example.ai', 'EXAMPLE.LIFE', 'Example.Life', 'my-site.example.photography', 'example.xn--p1ai', 'xn--e1afmkfd.xn--p1ai', 'пример.рф', 'مثال.إختبار', '例え.テスト', 'exämple.café', 'example.zzfuture',
    'example.life/sign', 'example.life/a_(b)', 'example.life:8080', 'example.life:8080/x?y=1#z', 'example.life?x=1', 'example.life#top', 'www.example.life', 'example.org',
    '192.0.2.10', '192.0.2.10:8080/x', '[2001:db8::1]:443/x', '2001:db8::1', 'localhost:3000/x', 'pat@example.life', 'pat.s+x@example.ai', 'user:pw@example.life/x',
    'https://example.life', 'HTTPS://Example.life/x', 'https:example.life', 'ftp://example.life/x', 'app+x://open/thing', 'mailto:pat@example.life', 'tel:+15555550100', 'javascript:alert(1)',
    // look-alike dots, wide letters and invisible characters
    'example。life', 'example．life', 'example｡life', 'example․life', 'example﹒life', 'example·life', 'example•life', 'ｅｘａｍｐｌｅ．ｌｉｆｅ', 'example\u200b.life', 'example.\u200dlife', 'exam\u00adple.li\u2060fe', 'example.\ufe0flife', 'example\u202e.life',
    // formatting, a space the email would close up, and coded characters
    'example.**life**', '**example**.life', '*example*.*life*', 'exam**ple.li**fe', 'example.**life', 'example`.`life', 'example .life', 'example.life/**x**', 'example&#46;life', 'example&#x2e;life', 'example&period;life', 'example.li<b>fe</b>', 'example<!-- x -->.life',
  ])('takes out %j', a => {
    for (const [label, words] of [[`Sign at ${a}`, 'Sign at'], [`Sign at ${a}, {first}!`, 'Sign at, Jordan!'], [`Sign here (${a}) now`, 'Sign here now'], [`Sign “${a}” now`, 'Sign now'], [`**${a}** Sign now`, 'Sign now'], [a, std], [`(${a})`, std]]) if (!(a.includes('*') && label.startsWith('**'))) check(kind, label, words);
  });
  it.each([
    ['[Sign here](https://example.life)', 'Sign here'], ['[Sign here](example.life)', 'Sign here'], ['[Sign here](https://example.life/a_(b)_(c))', 'Sign here'], ['[Sign here](https://example.life "Title (x)")', 'Sign here'],
    ['[Sign at example.life](https://example.ai)', 'Sign at'], ['[**Sign** [here]](https://example.life)', 'Sign [here]'], ['[Sign here](https://example.life', 'Sign here'], ['<https://example.life> Sign', 'Sign'], ['![Sign](https://example.life/x.png)', 'Sign'], ['[](https://example.life)', std],
    ['<a href="https://example.life">Sign now</a>', 'Sign now'], ['<a title=">" href=\'https://example.life\'>Sign</a> now', 'Sign now'], ['<a href=https://example.life>Sign</a', 'Sign</a'], ['Sign <img src="https://example.life/x.png">', 'Sign'], ['Sign <a href="https://example.life', 'Sign'],
    ['Sign at example.life, example.ai', 'Sign at'], ['Sign. example.life', 'Sign.'], ['Sign now: example.life!', 'Sign now!'], ["Sign example.life's form", 'Sign form'], ['Sign example.life-now please', 'Sign please'],
    ['Sign now\nexample.life\nThank you', 'Sign now\nThank you'], ['a.(example.life)com Sign', 'Sign'], ['Go example https://x.example/y .life', 'Go example'],
    // a missing space reads as an address, so both words go; the preview shows it
    ['Sign today.Thanks', 'Sign'], ['today.Thanks', std],
  ])('%j reads %j', (label, words) => { check(kind, label, words); });
  it.each([
    'Sign by 5 p.m. today', 'Sign at 9 a.m., please', 'Sign your U.S. form', 'U.S.-based members, sign here', 'e.g. sign here', 'Sign for Dr. Smith', 'Form No. 5', 'Form No.5', 'Your $4,000.00 AD&D certificate', 'Version 2.0', 'Sign... thanks', 'Sign here...thanks', 'Wait… sign',
    'Call 555.555.0100', 'Sign at 10:30', 'Sign by 12.29.2026', 'Sign and/or save', 'Fírmelo aquí, José Muñoz', "Voilà, c’est à vous", 'Formulari del col·legi', '签名。谢谢', '👩‍👩‍👧 Sign here ❤️', 'Sign (it takes 2 minutes) [now]', 'It’s ready: sign “here”', 'Sign • Save • Relax', 'Ph.D. sign here', '5 < 6 & 7 > 3', 'Sign @ home', 'a::b', 'Sign - now -',
  ])('keeps %j', label => { check(kind, label, label); });
  it('formatting around what is left stays, and fields are filled before looking', () => {
    expect(check(kind, '**Sign at example.life** *now*, {first}', 'Sign at now, Jordan').html).toBe('<b>Sign at</b> <i>now</i>, Jordan');
    expect(check(kind, '**Sign** *example.life* here', 'Sign here').html).toBe('<b>Sign</b> here');
    check(kind, 'Sign at {first}.life', 'Sign at'); check(kind, 'Please sign, {first}!', 'Please sign, example!', 'example'); check(kind, 'Please sign, {first}!', 'Please sign!', 'example.life');
  });
  it('very long wording is quick', () => {
    const t = Date.now();
    for (const x of ['a.', 'a-', '[', '(', '<a ', 'a@', '1:', '/', "'", '**a', 'a.b/']) signing(kind, x.repeat(4000 / x.length));
    expect(Date.now() - t).toBeLessThan(3000);
  });
});
