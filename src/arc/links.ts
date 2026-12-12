// "Add from links" (George, 2026-12-12): a list of links (PDFs, PowerPoints, Word files, text files, Zoom clips, web
// pages) is read on the server and each becomes one of Spotter's sources, part 'w:<hash>', credited and titled.
// Used for the 50 Mil God's Way agency site and anything like it.
import { unzipSync, strFromU8 } from 'fflate';

export const LINKS_KEY = 'dispatch-arc-links';
export interface LinkItem { url: string; title: string; from?: string }
export interface LinkDone { url: string; title: string; ok: boolean; chars?: number; why?: string }

/** A short stable id for a link. */
export function linkId(url: string): string {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) { h ^= url.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + url.length.toString(36);
}

export const zoomClipId = (url: string) => url.match(/zoom\.us\/clips\/share\/([\w-]{10,})/)?.[1] ?? null;

/** Zoom Clips' transcript lines as text with a time mark about every minute. */
export function zoomText(list: { startTime?: string; text?: string }[]): string {
  const out: string[] = []; let para: string[] = [], mark = -Infinity;
  for (const x of list) {
    if (!x.text?.trim()) continue;
    const [h = '0', m = '0', s = '0'] = String(x.startTime ?? '0:0:0').split(':');
    const t = +h * 3600 + +m * 60 + parseFloat(s);
    if (t - mark >= 60) { if (para.length) out.push(para.join(' ')); const mm = Math.floor(t / 60), ss = Math.floor(t % 60); para = [`[${mm}:${String(ss).padStart(2, '0')}]`]; mark = t; }
    para.push(x.text.trim());
  }
  if (para.length) out.push(para.join(' '));
  return out.join('\n\n');
}

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');

/** Text of a .pptx (slide by slide, with speaker notes) or .docx (paragraph by paragraph). */
export function officeText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: f => /^(ppt\/slides\/slide\d+|ppt\/notesSlides\/notesSlide\d+|word\/document)\.xml$/.test(f.name) });
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  const para = (xml: string, tag: string) => xml.split(new RegExp(`</${tag}>`)).map(p => unxml([...p.matchAll(/<(?:a|w):t(?:\s[^>]*)?>([^<]*)<\/(?:a|w):t>/g)].map(m => m[1]).join('')).trim()).filter(Boolean);
  if (files['word/document.xml']) return para(strFromU8(files['word/document.xml']), 'w:p').join('\n');
  const slides = Object.keys(files).filter(f => f.startsWith('ppt/slides/')).sort((a, b) => num(a) - num(b));
  return slides.map(f => {
    const n = num(f), notes = files[`ppt/notesSlides/notesSlide${n}.xml`];
    const body = para(strFromU8(files[f]), 'a:p').join('\n');
    const nt = notes ? para(strFromU8(notes), 'a:p').filter(l => !/^\d+$/.test(l)).join(' ') : '';
    return `Slide ${n}:\n${body}${nt ? `\nNotes: ${nt}` : ''}`;
  }).join('\n\n');
}

/** Readable text of a web page: no scripts, styles or menus. */
export function htmlText(html: string): string {
  return unxml(html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|section)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

export function tidy(t: string): string {
  return t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
