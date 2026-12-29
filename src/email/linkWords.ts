// The words of the AD&D signing link. The client's own link is the only place they may lead, so any other address the
// agent types there is taken out (Codex review of PR #90, F3). No list of endings (.com, .life…): an address is judged by
// its shape, on the words as the client will see them, with fields filled in and bold and italics applied.
// Pure; tested in test/linkWords.test.ts.

const CJK = '[\\p{sc=Han}\\p{sc=Hira}\\p{sc=Kana}\\p{sc=Hang}\\p{sc=Thai}]';
/** a dot, or a character that looks or works like one. Not a full stop inside a Chinese, Japanese or Arabic-script
 *  sentence, nor the dot in Catalan "col·legi". */
const DOT = `(?:[.\\u2024\\u0701\\u0702\\ua4f8\\ua60e\\u2022\\u2027\\u2219\\u22c5\\u30fb]|(?<!${CJK})[\\u3002]|[\\u3002](?!${CJK})|(?<!\\p{sc=Arab})\\u06d4|\\u06d4(?!\\p{sc=Arab})|(?<!l)\\u00b7|\\u00b7(?!l))`;
const CH = '\\p{L}\\p{M}\\p{N}\\p{Extended_Pictographic}_\\-';
/** the end of an address: up to a space, without the punctuation or bracket that closes the sentence around it */
const END = '(?=[)\\]}>"\'’”».,;:!?]*(?:\\s|$))';
const TAIL = `(?::\\d+)?(?:[/\\\\#]\\S*?${END}|\\?[^\\s?!.,;:)]\\S*?${END})?`;
const NAME = `[${CH}'’&]*[${CH}](?:${DOT}[${CH}]+)*${DOT}(?:xn--[a-z0-9-]+|[\\p{L}\\p{M}]{2,}[${CH}]*)(?:['’]\\p{L}+)?`;
const IP4 = `\\d{1,3}(?:${DOT}\\d{1,3}){3}(?!\\d)`;
const HEX = '[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*';
const IP6 = `(?:\\[[0-9a-f:.%]*:[0-9a-f:.%]*:[0-9a-f:.%]*\\]|(?=[0-9a-f:]*\\d)(?:${HEX})?::(?:${HEX})?(?![${CH}:])|(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![${CH}:]))`;
const ADDRESS = new RegExp([
  `(?<![${CH}])[a-z][a-z0-9+.-]*:[/\\\\]{2}\\S*?${END}`, // any scheme://
  `(?<![${CH}])(?:(?:https?|hxxps?):\\S*?|(?:ftps?|mailto|tel|sms|javascript|data|file|intent):\\S+?)${END}`,
  `(?<![${CH}'’&])(?:[^\\s@/\\\\()<>\\[\\]"“”,;]+@)?(?:${IP4}|${NAME})${TAIL}`, // names, IP addresses and email addresses
  `(?<![${CH}:])${IP6}${TAIL}`,
  `(?<![${CH}])(?:localhost(?::\\d+)?(?![${CH}])|[a-z][a-z0-9-]*:\\d{2,5}(?=/))${TAIL}`,
].join('|'), 'giu');

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', period: '.', sol: '/', colon: ':', commat: '@' };
const point = (n: number) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '');
/** What the agent typed, with HTML and [link](address) markup reduced to its words, and invisible characters gone. */
export function wordsOnly(t: string): string {
  let s = t.replace(/&#x([0-9a-f]{1,6});/gi, (_m, h: string) => point(parseInt(h, 16))).replace(/&#(\d{1,7});/g, (_m, d: string) => point(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITY[n.toLowerCase()] ?? m)
    // the joiners inside an emoji are kept
    .replace(/(?<!\p{Extended_Pictographic}\p{Emoji_Modifier}?\ufe0f?)[\u200d\ufe0f]|(?![\u200d\ufe0f])[\p{Default_Ignorable_Code_Point}\p{Cf}]|(?![\n\t])\p{Cc}/gu, '');
  for (let before = ''; before !== s;) {
    before = s;
    s = s.replace(/<\/?[a-z!](?:"[^"]*"|'[^']*'|[^<>"'])*>|<\/?[a-z!][^<>]*>|<a\s[^<>]*$/gi, '')
      .replace(/!?\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]\((?:[^()\n]|\((?:[^()\n]|\([^()\n]*\))*\))*\)/g, '$1')
      .replace(/\[([^[\]\n]*)\]\([^\s()]+(?=\s|$)/g, '$1'); // a link with its last bracket missing
  }
  return s;
}

/** One thing in the email: a character the client sees (c), or a bold/italic tag (c = null). */
interface Bit { h: string; c: string | null }
const BRACKETS: Record<string, string> = { ')': '(', ']': '[', '}': '{', '>': '<' };

/** Takes every address out of rendered words, then the empty brackets, doubled commas and spaces that leaves behind.
 *  '' when no word is left. Words without an address come back untouched. */
export function withoutAddresses(html: string): string {
  let bits: Bit[] = [...html.matchAll(/<[^>]+>|&(amp|lt|gt|quot);|[\s\S]/gu)].map(([h, e]) => ({ h, c: e ? ENTITY[e] : h === '<br>' ? '\n' : h.length > 1 && h[0] === '<' ? null : h }));
  const drop = (gone: Set<number>) => { bits = bits.filter((_b, i) => !gone.has(i)); };
  /** Takes out what matches. seen: match the plain look of each character, past any stray * ` ~ between them. */
  const cut = (re: RegExp, seen = false): boolean => {
    let s = ''; const at: number[] = [];
    bits.forEach((b, i) => { if (b.c === null || (seen && /[*`~\u200d\ufe0f]/.test(b.c))) return; for (const u of (seen ? b.c.normalize('NFKC') : b.c).split('')) { s += u; at.push(i); } });
    const gone = new Set<number>();
    for (const m of s.matchAll(re)) if (m[0]) {
      const from = at[m.index], to = at[m.index + m[0].length - 1];
      for (let i = from; i <= to; i++) if (bits[i].c !== null) gone.add(i);
      if (seen) { bits[from] = { h: ' ', c: ' ' }; gone.delete(from); } // a space, so the words around it don't run together
    }
    drop(gone); return gone.size > 0;
  };
  let changed = false;
  while (cut(ADDRESS, true)) {
    changed = true;
    const open: number[] = [], stray = new Set<number>();
    bits.forEach((b, i) => { if (!b.c) return; if ('([{<'.includes(b.c)) open.push(i); else if (BRACKETS[b.c]) { if (open.length && bits[open[open.length - 1]].c === BRACKETS[b.c]) open.pop(); else stray.add(i); } });
    drop(new Set([...open, ...stray]));
    while (cut(/\(\s*\)|\[\s*\]|\{\s*\}|<\s*>|"\s*"|“\s*”|‘\s*’|(?<!\S)'\s*'/g)) { /* pairs inside pairs */ }
    cut(/[ \t]+(?=[ \t\n,.!?;:)\]}”]|$)|(?<=[\n([{“])[ \t]+/g);
    cut(/[,;:](?=\s*[,.!?;:])/g);
    cut(/\n(?=\s*\n)|^[\s,.!?;:/\\|&–—-]+|[\s,;:/\\|&–—-]+$/g);
  }
  if (!bits.some(b => b.c && /[\p{L}\p{N}]/u.test(b.c))) return '';
  let out = bits.map(b => b.h).join('');
  if (changed) for (let before = ''; before !== out;) { before = out; out = out.replace(/<([bi])>(\s*)<\/\1>/g, '$2'); }
  return out;
}
