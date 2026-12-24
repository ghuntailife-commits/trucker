// A message body as plain lines (T-030). Never loads anything, never opens an attachment, never keeps HTML.
import { headersOf, type GmailPart } from './gmail';

export interface Line { text: string; quoted: boolean }
export interface Body { plain: Line[] | null; html: Line[] | null; forwarded: boolean }
export type BodyResult = { ok: true; body: Body } | { ok: false; reason: 'unreadableBody' | 'bodyTooLarge' };

const MAX_BYTES = 512 * 1024, MAX_PARTS = 60, MAX_DEPTH = 12, MAX_NEST = 200;
const CHARSETS = new Set(['utf-8', 'us-ascii', 'iso-8859-1', 'windows-1252']);

function decode(p: GmailPart): string | null {
  const type = headersOf(p, 'Content-Type')[0] ?? '';
  const charset = (/charset\s*=\s*"?([^\s;"]+)/i.exec(type)?.[1] ?? 'utf-8').toLowerCase();
  const data = p.body?.data ?? '';
  if (!CHARSETS.has(charset) || !/^[\w-]*={0,2}$/.test(data)) return null;
  try { return new TextDecoder(charset, { fatal: true }).decode(Buffer.from(data, 'base64url')); } catch { return null; }
}

export function readBody(payload: GmailPart): BodyResult {
  const plain: string[] = [], html: string[] = [];
  let bytes = 0, parts = 0, bad: 'unreadableBody' | 'bodyTooLarge' | null = null;
  const walk = (p: GmailPart, depth: number) => {
    if (bad) return;
    if (++parts > MAX_PARTS || depth > MAX_DEPTH) { bad = 'bodyTooLarge'; return; }
    const mime = String(p.mimeType ?? '').toLowerCase();
    // Files and attached emails are left alone, whatever type they claim to be.
    if (p.filename || p.body?.attachmentId || mime === 'message/rfc822' || /^\s*attachment/i.test(headersOf(p, 'Content-Disposition')[0] ?? '')) return;
    if (mime.startsWith('multipart/')) { for (const c of Array.isArray(p.parts) ? p.parts : []) walk(c, depth + 1); return; }
    if (mime !== 'text/plain' && mime !== 'text/html') return;
    bytes += (p.body?.data ?? '').length * 0.75;
    if (bytes > MAX_BYTES) { bad = 'bodyTooLarge'; return; }
    const text = decode(p);
    if (text == null) bad = 'unreadableBody'; else (mime === 'text/plain' ? plain : html).push(text);
  };
  walk(payload, 0);
  if (bad) return { ok: false, reason: bad };
  if (!plain.length && !html.length) return { ok: false, reason: 'unreadableBody' };
  const htmlLines = html.length ? html.map(htmlToLines) : null;
  if (htmlLines?.some(l => !l)) return { ok: false, reason: 'unreadableBody' };
  const a = plain.length ? markHistory(plainToLines(plain.join('\n'))) : null, b = htmlLines ? markHistory(htmlLines.flatMap(l => l!)) : null;
  return { ok: true, body: { plain: a?.lines ?? null, html: b?.lines ?? null, forwarded: !!(a?.forwarded || b?.forwarded) } };
}

/** Collapse spacing and drop invisible characters. Direction overrides are kept so that a field using one reads as unreadable. */
const tidy = (s: string) => s.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '').replace(/[^\S\t]+/g, ' ').replace(/ ?\t ?/g, '\t').trim();

export const plainToLines = (text: string): Line[] => text.split(/\r\n|\r|\n/).map(raw => {
  const m = /^(?: ?>)+ ?/.exec(raw);
  return { text: tidy(m ? raw.slice(m[0].length) : raw), quoted: !!m };
});

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', bull: '\u2022', middot: '\u00b7' };
const entities = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (all, d, x, n) => {
  if (n) return ENTITIES[n.toLowerCase()] ?? all;
  const code = d ? Number(d) : parseInt(x, 16);
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
});

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Content is not for reading. */
const DROP = new Set(['script', 'style', 'title', 'template', 'noscript', 'iframe', 'object', 'svg', 'math', 'textarea', 'select', 'audio', 'video']);
const BLOCK = new Set(['p', 'div', 'br', 'hr', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'section', 'article', 'header', 'footer', 'address', 'center', 'form', 'fieldset', 'blockquote', 'body', 'html', 'caption']);
const HIDDEN = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:;|!|$)|font-size\s*:\s*0(?:\.0+)?(?:px|pt|em|%)?\s*(?:;|!|$)|mso-hide\s*:\s*all)/i;

interface Frame { lines: Line[]; cur: string; quoted: boolean }
interface Table { row: Line[][]; frame: Frame | null }

/**
 * HTML to lines with a small one-pass reader. Table cells in a row become one tab-separated line. Scripts, styles, comments,
 * hidden text, images and link targets are dropped. Null = nested too deeply to trust.
 */
export function htmlToLines(html: string): Line[] | null {
  const root: Frame = { lines: [], cur: '', quoted: false }, tables: Table[] = [];
  const lower = html.toLowerCase();
  let quote = 0, i = 0, skip: { name: string; depth: number } | null = null;
  const frame = () => { for (let t = tables.length - 1; t >= 0; t--) if (tables[t].frame) return tables[t].frame!; return root; };
  const flush = (f: Frame) => { const text = tidy(f.cur.replace(/\s+/g, ' ')); f.lines.push({ text, quoted: f.quoted || (!text && quote > 0) }); f.cur = ''; f.quoted = false; };
  const add = (s: string) => { const f = frame(); f.cur += s; if (quote && s.trim()) f.quoted = true; };
  const endCell = (t: Table) => { if (!t.frame) return; flush(t.frame); t.row.push(t.frame.lines.filter(l => l.text)); t.frame = null; };
  const endRow = (t: Table) => {
    endCell(t);
    const cells = t.row.filter(c => c.length), out = frame();
    t.row = [];
    if (out.cur.trim()) flush(out);
    if (cells.length > 1 && cells.every(c => c.length === 1)) out.lines.push({ text: cells.map(c => c[0].text).join('\t'), quoted: cells.some(c => c[0].quoted) });
    else for (const c of cells) out.lines.push(...c);
  };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { if (!skip) add(entities(html.slice(i))); break; }
    if (lt > i && !skip) add(entities(html.slice(i, lt)));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    const c = html[lt + 1] ?? '';
    if (c === '!' || c === '?') { const e = html.indexOf('>', lt); if (e < 0) break; i = e + 1; continue; }
    if (!/[a-z/]/i.test(c)) { if (!skip) add('<'); i = lt + 1; continue; }
    // To the end of the tag, stepping over quoted attribute values.
    let e = lt + 1, q = '';
    for (; e < html.length; e++) { const ch = html[e]; if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break; }
    if (e >= html.length) break;
    const tag = html.slice(lt + 1, e), close = tag[0] === '/', name = /^\/?([a-z][a-z0-9:]*)/i.exec(tag)?.[1].toLowerCase() ?? '';
    i = e + 1;
    if (skip) {
      if (name === skip.name) { skip.depth += close ? -1 : 1; if (!skip.depth) skip = null; }
      continue;
    }
    if (!name) continue;
    if (!close && !VOID.has(name)) {
      const style = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag), css = entities(style?.[1] ?? style?.[2] ?? style?.[3] ?? '');
      const attrs = tag.replace(/"[^"]*"|'[^']*'/g, '""');
      if (DROP.has(name)) {
        // These hold raw text: the first closing tag ends them.
        const end = lower.indexOf(`</${name}`, i);
        if (end < 0) break;
        i = end; skip = { name, depth: 1 }; continue;
      }
      if (HIDDEN.test(css) || /\shidden(?=[\s=/]|$)/i.test(attrs)) { skip = { name, depth: 1 }; continue; }
    }
    if (name === 'table') {
      if (!close) { if (tables.length >= MAX_NEST) return null; flush(frame()); tables.push({ row: [], frame: null }); }
      else if (tables.length) { endRow(tables[tables.length - 1]); tables.pop(); }
    } else if (name === 'tr' && tables.length) endRow(tables[tables.length - 1]);
    else if ((name === 'td' || name === 'th') && tables.length) {
      const t = tables[tables.length - 1];
      endCell(t);
      if (!close) t.frame = { lines: [], cur: '', quoted: false };
    } else if (BLOCK.has(name)) {
      flush(frame());
      if (name === 'blockquote') quote = Math.max(0, quote + (close ? -1 : 1));
    }
  }
  while (tables.length) { endRow(tables[tables.length - 1]); tables.pop(); }
  flush(root);
  return root.lines;
}

/** Mark everything from earlier emails as quoted, for mail programs that don't indent it. */
export function markHistory(input: Line[]): { lines: Line[]; forwarded: boolean } {
  const lines = input.map(l => ({ ...l }));
  const rest = (from: number) => { for (let k = from; k < lines.length; k++) lines[k].quoted = true; };
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].quoted) continue;
    const t = lines[i].text;
    if (/^-{4,}\s*Forwarded message\s*-{4,}$/i.test(t) || /^Begin forwarded message:$/i.test(t)) { rest(i); return { lines, forwarded: true }; }
    if (/^-{2,}\s*Original (?:Message|Appointment)\s*-{2,}$/i.test(t)) { rest(i); break; }
    if (/^From:[ \t]*\S/i.test(t)) {
      const next = lines.slice(i + 1, i + 7).map(l => l.text);
      if (next.some(x => /^(?:Sent|Date):/i.test(x)) && next.some(x => /^(?:To|Subject):/i.test(x))) { rest(i); break; }
    }
    if (/^On\b/.test(t) && t.length < 300) {
      const span = [1, 2, 3].find(n => /\bwrote:$/.test(lines.slice(i, i + n).map(l => l.text).join(' ')) && lines.slice(i, i + n).every(l => !l.quoted));
      if (!span) continue;
      for (let k = i; k < i + span; k++) lines[k].quoted = true;
      const after = lines.slice(i + span).find(l => l.text);
      if (after && !after.quoted) { rest(i); break; }
    }
  }
  return { lines, forwarded: false };
}
