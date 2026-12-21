// Fills AIL questionnaires (flat scans) by writing the answers onto the original PDF (George, 2026-12-11).
// Works in the browser and in tests: pdf-lib only.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { emailWords, type MyEmails } from '../email/words';

export type FieldKind = 'name' | 'nameR' | 'app' | 'sig' | 'date' | 'asig' | 'adate';
export interface QField { x: number; y: number; w: number; k?: FieldKind }
export interface QBox { x: number; y: number; w: number; h: number }
export interface QPage { w: number; h: number; fields: QField[]; boxes?: QBox[] }
export interface QForm { id: string; title: string; pages: QPage[] }
/** A check or X (or a bit of text) put anywhere on the page, for the boxes and circles. Points from the top-left. */
export interface Mark { page: number; x: number; y: number; t: 'check' | 'x' | 'text'; text?: string }
export interface Answers { lines: Record<string, string>; boxes: Record<string, string>; marks: Mark[] }
export interface Common { name: string; app: string; date: string; /** the agent's adopted signature, PNG bytes */ sig?: Uint8Array | null }

export const fieldKey = (page: number, i: number) => `${page}:${i}`;
/** "Signed virtually - Jane Doe": George's rule for the client's signature line. */
export const virtualSig = (name: string) => (name.trim() ? `Signed virtually - ${name.trim()}` : '');

/** What a tagged line holds before the agent types anything: name, application number, today, the client's virtual signature. */
export function prefill(f: QForm, c: Common): Record<string, string> {
  const out: Record<string, string> = {};
  f.pages.forEach((p, pi) => p.fields.forEach((x, i) => {
    const v = x.k === 'name' || x.k === 'nameR' ? c.name : x.k === 'app' ? c.app : x.k === 'date' || x.k === 'adate' ? c.date : x.k === 'sig' ? virtualSig(c.name) : '';
    if (v) out[fieldKey(pi, i)] = v;
  }));
  return out;
}

/** Shrinks the font until the text fits the width (down to 6 pt), else cuts it. */
function fit(font: PDFFont, text: string, w: number, size = 10): { text: string; size: number } {
  let s = size;
  while (s > 6 && font.widthOfTextAtSize(text, s) > w) s -= 0.5;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(t, s) > w) t = t.slice(0, -1);
  return { text: t, size: s };
}

/** Words wrapped into a box, smallest font that fits (8 down to 6 pt). */
export function wrap(font: PDFFont, text: string, w: number, h: number): { lines: string[]; size: number } {
  for (let s = 8; s >= 6; s -= 0.5) {
    const lines: string[] = [];
    for (const para of text.split(/\n/)) {
      let cur = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = cur ? `${cur} ${word}` : word;
        if (font.widthOfTextAtSize(next, s) <= w || !cur) cur = next; else { lines.push(cur); cur = word; }
      }
      lines.push(cur);
    }
    if (lines.length * s * 1.15 <= h || s === 6) return { lines: lines.slice(0, Math.floor(h / (s * 1.15))), size: s };
  }
  return { lines: [], size: 6 };
}

const INK = rgb(0.05, 0.1, 0.4);

/** The questionnaire with the answers written in, as PDF bytes. */
export async function fillForm(pdf: Uint8Array | ArrayBuffer, f: QForm, a: Answers, c: Common): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const [font, ital, bold] = await Promise.all([doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaOblique), doc.embedFont(StandardFonts.HelveticaBold)]);
  const sig = c.sig?.length ? await doc.embedPng(c.sig) : null;
  const pages = doc.getPages();
  f.pages.forEach((q, pi) => {
    const page: PDFPage | undefined = pages[pi]; if (!page) return;
    const { width, height } = page.getSize(); const sx = width / q.w, sy = height / q.h;
    const X = (x: number) => x * sx, Y = (y: number) => height - y * sy;
    q.fields.forEach((fl, i) => {
      if (fl.k === 'asig') {
        if (!sig) return;
        const k = Math.min((fl.w - 8) / sig.width, 22 / sig.height);
        page.drawImage(sig, { x: X(fl.x + 6), y: Y(fl.y) + 1, width: sig.width * k * sx, height: sig.height * k * sy });
        return;
      }
      const v = (a.lines[fieldKey(pi, i)] ?? '').trim(); if (!v) return;
      const left = fl.k === 'nameR' ? fl.x + fl.w * 0.66 : fl.x + 3, w = fl.k === 'nameR' ? fl.w * 0.33 : fl.w - 6;
      const ff = fl.k === 'sig' ? ital : font, t = fit(ff, v, w * sx);
      page.drawText(t.text, { x: X(left), y: Y(fl.y) + 2.5, size: t.size, font: ff, color: INK });
    });
    (q.boxes ?? []).forEach((b, i) => {
      const v = (a.boxes[fieldKey(pi, i)] ?? '').trim(); if (!v) return;
      const wr = wrap(font, v, b.w * sx, b.h * sy);
      wr.lines.forEach((l, j) => page.drawText(l, { x: X(b.x), y: Y(b.y) - wr.size * (j + 1) * 1.15 + 1, size: wr.size, font, color: INK }));
    });
    for (const m of a.marks) {
      if (m.page !== pi) continue;
      if (m.t === 'check') {   // drawn as two strokes, so it looks the same in every PDF viewer
        const cx = X(m.x), cy = Y(m.y);
        page.drawLine({ start: { x: cx - 4.5, y: cy + 0.5 }, end: { x: cx - 1.2, y: cy - 3.5 }, thickness: 1.8, color: INK });
        page.drawLine({ start: { x: cx - 1.2, y: cy - 3.5 }, end: { x: cx + 5, y: cy + 5 }, thickness: 1.8, color: INK });
      }
      else if (m.t === 'x') page.drawText('X', { x: X(m.x) - 4, y: Y(m.y) - 4.5, size: 12, font: bold, color: INK });
      else if (m.text?.trim()) page.drawText(m.text.trim(), { x: X(m.x), y: Y(m.y) - 4, size: 10, font, color: INK });
    }
  });
  return doc.save();
}

/** "Jane Doe - Blood pressure questionnaire.pdf" */
export const formFileName = (name: string, f: QForm) =>
  `${(name.trim() || 'Client').replace(/[\\/:*?"<>|]/g, '')} - ${f.title}${/sheet|addendum/i.test(f.title) ? '' : ' questionnaire'}.pdf`;

/** How each questionnaire is named in the email subject (George: "Jason Boggess - High Blood Pressure Q - 12345"). */
const SUBJECT_NAME: Record<string, string> = {
  alcohol: 'Alcohol Q', arrest: 'Arrest Q', back: 'Back Joint Q', bp: 'High Blood Pressure Q', cancer: 'Cancer Tumor Q',
  child: 'Child Coverage Q', depression: 'Depression Q', diabetic: 'Diabetic Q', digestive: 'Digestive Tract Q', drug: 'Drug Q', habits: 'Habits Addendum',
  murmur: 'Heart Murmur Q', heart: 'Heart Circulatory Q', kidney: 'Kidney Q', medical: 'Medical Info Sheet', respiratory: 'Respiratory Q', seizure: 'Seizure Q',
};
export const subjectName = (f: QForm) => SUBJECT_NAME[f.id] ?? `${f.title} Q`;
/** "Name - Form Q[, Form Q] - policy number"; the number is left off until it's typed. */
export const formsSubject = (name: string, forms: QForm[], policy: string) =>
  [name.trim(), forms.map(subjectName).join(', '), policy.trim()].filter(Boolean).join(' - ');

/** "the diabetic questionnaire", "the drug and alcohol use questionnaires", "the drug questionnaire and the medical info sheet". */
export function formsPhrase(forms: QForm[]): string {
  const sheet = (f: QForm) => /sheet|addendum/i.test(f.title);
  const qs = forms.filter(f => !sheet(f)).map(f => f.title.toLowerCase().replace(/\s*\/\s*/g, '/'));
  const others = forms.filter(sheet).map(f => f.title.toLowerCase());
  const and = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const parts = [...(qs.length ? [`${and(qs)} questionnaire${qs.length > 1 ? 's' : ''}`] : []), ...others].map(x => `the ${x}`);
  return parts.join(' and ');
}
/** Good morning / afternoon / evening on the agent's clock. */
export function greeting(now: number, tz: string): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
/** The questionnaire email (George, 2026-12-11: his own wording); the agent's email signature follows it. */
/** The message, in the agent's own wording when they changed it in My emails (George, 2026-12-21). */
export function formsBody(forms: QForm[], name: string, policy: string, now: number, tz: string, mine?: MyEmails, agent = ''): string {
  return emailWords(mine, { agent }).text('forms.body', { greeting: greeting(now, tz), forms: formsPhrase(forms), name: name.trim().toUpperCase(), policy: policy.trim() })
    .replace(/[ \t]+\n/g, '\n');
}
/** Where questionnaires usually go (George, 2026-12-11). */
export const FORMS_TO = 'eapps@ariasagencies.com';
