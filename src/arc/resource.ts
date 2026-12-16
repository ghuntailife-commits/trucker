// AIL's agent resource center (arc.impact.ailife.com, George 2026-12-16): its guides, FAQs and underwriting sheets become
// Spotter sources of the ARCbot kind (part 'd:r<id>'), since they are AIL's own documents. The site needs George's
// sign-in, so his browser fetches each file and hands it over through a signed upload (app/api/arc/upload). Here: the
// text of a file, and whether Spotter already has the same document under another name.
import { htmlText, linkId, officeText, tidy } from './links';

/** The part a resource-center file is kept under: stable per link, outside the notebook's numbered 'd:0000' parts. */
export const resourcePart = (url: string) => `d:r${linkId(url)}`;

/** Readable text of an old Word file that is really a web page or RTF (the resource center has both under .doc). */
export function rtfText(rtf: string): string {
  return rtf.replace(/\\par[d]?\b/g, '\n').replace(/\{\\\*[^{}]*\}/g, '').replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '').replace(/[ \t]+/g, ' ').trim();
}

/** What kind of file the bytes are, by their first bytes first and the name second. */
export function fileKind(name: string, b: Uint8Array): 'pdf' | 'zip' | 'ole' | 'html' | 'rtf' | 'text' | 'other' {
  const head = new TextDecoder('latin1').decode(b.slice(0, 512)).toLowerCase();
  if (head.startsWith('%pdf')) return 'pdf';
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole';
  if (head.startsWith('{\\rtf')) return 'rtf';
  if (/<html|<!doctype html|<body|xmlns:w=/.test(head)) return 'html';
  if (/\.(txt|csv|md)$/i.test(name)) return 'text';
  return 'other';
}

/** Word 5-word runs, hashed: enough to tell that two documents say the same thing. */
export function shingles(text: string): Set<number> {
  const w = text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set<number>();
  for (let i = 0; i + 5 <= w.length; i++) {
    const s = w.slice(i, i + 5).join(' ');
    let h = 2166136261;
    for (let j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619); }
    out.add(h >>> 0);
  }
  return out;
}

/** How much of the new text is already in the old one (0 to 1). */
export function containment(fresh: Set<number>, old: Set<number>): number {
  if (!fresh.size) return 0;
  let n = 0;
  for (const h of fresh) if (old.has(h)) n++;
  return n / fresh.size;
}

/** A file name or link label turned into a plain title. */
export function resourceTitle(label: string, url: string): string {
  const file = decodeURIComponentSafe(url.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const l = label.replace(/\s+/g, ' ').trim();
  const generic = !l || /^(pdf|word|excel|adobe|powerpoint|click here.*|.*click here.*|need a .*|[a-z]{2})$/i.test(l);
  return generic ? file : l;
}

function decodeURIComponentSafe(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }

/** The readable text of one resource-center file. */
export async function resourceText(name: string, bytes: Uint8Array, agent?: string): Promise<{ text: string; kind: string } | { why: string }> {
  const kind = fileKind(name, bytes);
  if (kind === 'pdf') {
    const { pdfText, scannedPdfText } = await import('./linksServer');
    const t = await pdfText(bytes.slice());
    if (t.replace(/Page \d+:\s*/g, '').trim().length > 40) return { text: t, kind: 'PDF' };
    const read = await scannedPdfText(bytes, agent).catch(() => '');
    return read.length > 40 ? { text: read, kind: 'PDF (scanned, read by Claude)' } : { why: 'the PDF has no readable text' };
  }
  if (kind === 'zip') {
    if (/\.xlsx$/i.test(name)) {
      const { default: readXlsxFile } = await import('read-excel-file/node');
      const sheets = await readXlsxFile(Buffer.from(bytes));
      const rows = (r: unknown[][]) => r.map(x => x.map(c => c == null ? '' : String(c)).join(' | ')).filter(l => l.replace(/[ |]/g, '')).join('\n');
      return { text: sheets.map(s => `Sheet: ${s.sheet}\n${rows(s.data as unknown[][])}`).join('\n\n'), kind: 'Excel sheet' };
    }
    return { text: officeText(bytes), kind: /\.pptx$/i.test(name) ? 'PowerPoint' : 'Word document' };
  }
  if (kind === 'ole') {
    if (/\.xls$/i.test(name)) return { why: 'old Excel (.xls) files are not read' };
    const { default: WordExtractor } = await import('word-extractor');
    const doc = await new WordExtractor().extract(Buffer.from(bytes));
    return { text: [doc.getBody(), doc.getTextboxes({ includeBody: false, includeHeadersAndFooters: false }), doc.getFootnotes()].filter(s => s?.trim()).join('\n\n'), kind: 'Word document' };
  }
  const raw = new TextDecoder().decode(bytes);
  if (kind === 'rtf') return { text: rtfText(raw), kind: 'Word document' };
  if (kind === 'html') return { text: htmlText(raw), kind: 'Word document (web page)' };
  if (kind === 'text') return { text: raw, kind: 'Text file' };
  return { why: 'Spotter can\'t read this kind of file' };
}

export { tidy };
