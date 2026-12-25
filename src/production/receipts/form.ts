// Reads the ten fields off an ARC form in an email (T-030).
// UNVERIFIED: the titles and labels below are assumptions from the field guide. They have never been compared with a real copy,
// and a label that differs makes the field "missing", which holds the message.
import type { Line } from './body';
import { FIELDS, type Field, type FieldRead, type FormFields } from './types';

export type FormId = 'delivery' | 'reopen';
export interface FormTemplate { id: FormId; titles: string[]; labels: Partial<Record<Field, string[]>>; subject: RegExp }

export const FORMS: FormTemplate[] = [
  {
    id: 'delivery', titles: ['Submission of Delivery Requirements', 'Submission of Delivery Requirements (C.O.D. and/or Signed Amendment)'],
    subject: /^Submission of Delivery Requirements\s*[-:\u2013]\s*(?:Policy\s*(?:Number|#)?\s*:?\s*)?(\S+)$/i,
    labels: {
      policyNumber: ['Policy Number', 'Policy #', 'Pol#'], agentNumber: ['Agent Number', 'Agent #'], insured: ['Insured', 'Insured Name', 'Name of Insured'],
      requestType: ['Request Type', 'Type of Request'], callDate: ['Date of Call', 'Call Date'], callTime: ['Time of Call', 'Call Time'],
      codAmount: ['C.O.D. Amount', 'COD Amount', 'Amount Due'], recode: ['Recode'], advance: ['Advance'], billingChange: ['Billing Change', 'Change Billing'],
    },
  },
  {
    id: 'reopen', titles: ['Reopen Request', 'Policy Reopen Request'], subject: /^(?:Policy )?Reopen Request\s*[-:\u2013]\s*(\S+)$/i,
    labels: { policyNumber: ['Policy Number', 'Policy #', 'Pol#'], agentNumber: ['Agent Number', 'Agent #'], insured: ['Insured', 'Insured Name', 'Name of Insured'] },
  },
];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[\s:]+$/, '').trim();
const TITLES = new Map(FORMS.flatMap(f => f.titles.map(t => [norm(t), f] as const)));

export const noFields = () => Object.fromEntries(FIELDS.map(f => [f, { ok: false, problem: 'missing' }])) as FormFields;
export interface FoundForm { id: FormId; quoted: boolean; fields: FormFields }
/** The fields a form has to have. The other seven don't exist on a reopen request. */
export const neededOn = (id: FormId): readonly Field[] => (id === 'delivery' ? FIELDS : ['policyNumber', 'agentNumber', 'insured']);

/** Every form in these lines. A form runs from its title to the next title, or to where quoting starts or stops. */
export function findForms(lines: Line[]): FoundForm[] {
  const out: FoundForm[] = [];
  for (let i = 0; i < lines.length; i++) {
    const form = TITLES.get(norm(lines[i].text));
    if (!form) continue;
    let end = i + 1;
    while (end < lines.length && (!lines[end].text || lines[end].quoted === lines[i].quoted) && !TITLES.has(norm(lines[end].text))) end++;
    out.push({ id: form.id, quoted: lines[i].quoted, fields: readFields(lines.slice(i + 1, end), form) });
    i = end - 1;
  }
  return out;
}

function readFields(lines: Line[], form: FormTemplate): FormFields {
  const byLabel = new Map(Object.entries(form.labels).flatMap(([f, names]) => names!.map(n => [norm(n), f as Field] as const)));
  const seen = new Map<Field, string[]>();
  for (const { text } of lines) {
    // "Label: value" or "Label<tab>value". Only the same line counts: guessing from the next line could pick up something else.
    const m = /^([^:\t]{1,60})(?::[\t ]*|\t)(.*)$/.exec(text);
    const field = byLabel.get(norm(m ? m[1] : text));
    if (field) seen.set(field, [...(seen.get(field) ?? []), (m?.[2] ?? '').trim()]);
  }
  const type = seen.get('requestType')?.length === 1 ? CLEAN.requestType(seen.get('requestType')![0], null) : null;
  return Object.fromEntries(FIELDS.map((f): [Field, FieldRead] => {
    const v = seen.get(f) ?? [];
    if (v.length > 1) return [f, { ok: false, problem: 'repeated' }];
    if (!v.length || !v[0]) return [f, { ok: false, problem: 'missing' }];
    const value = CLEAN[f](v[0], type);
    return [f, value == null ? { ok: false, problem: 'unreadable' } : { ok: true, value }];
  })) as FormFields;
}

/** Policy and agent numbers are text. They are never turned into a number, so leading zeros survive. */
export const cleanId = (s: string) => { const t = s.trim().toUpperCase(); return /^[A-Z0-9][A-Z0-9-]{2,19}$/.test(t) && /\d/.test(t) ? t : null; };
export const cleanName = (s: string) => {
  const t = s.normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  return t.length <= 120 && /\p{L}/u.test(t) && /^[\p{L}\p{M}\p{N} .,'-]+$/u.test(t) ? t : null;
};
const cleanFlag = (s: string) => (/^(?:yes|y|true)$/i.test(s) ? 'yes' : /^(?:no|n|false)$/i.test(s) ? 'no' : null);
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function cleanDate(s: string): string | null {
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s), iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s), long = /^([a-z]+) (\d{1,2}), (\d{4})$/i.exec(s);
  const [y, m, d] = us ? [+us[3], +us[1], +us[2]] : iso ? [+iso[1], +iso[2], +iso[3]] : long ? [+long[3], MONTHS.indexOf(long[1].toLowerCase()) + 1, +long[2]] : [0, 0, 0];
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
/** Seconds are kept when the form prints them, so 2:05, 2:05:00 and 2:05:59 are three different values. */
function cleanTime(s: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i.exec(s), h24 = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (+((m ?? h24)?.[3] ?? 0) > 59) return null;
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] < 60) return `${String((+m[1] % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${m[2]}${m[3] ? `:${m[3]}` : ''}`;
  return h24 && +h24[1] < 24 && +h24[2] < 60 ? s : null;
}
const REQUEST: Record<string, string> = { 'cod only': 'codOnly', 'signed amendment only': 'amendmentOnly', 'cod and signed amendment': 'codAndAmendment' };

const CLEAN: Record<Field, (s: string, type: string | null) => string | null> = {
  policyNumber: cleanId, agentNumber: cleanId, insured: cleanName,
  requestType: s => REQUEST[s.toLowerCase().replace(/\bc\.o\.d\.?/g, 'cod').replace(/\s+/g, ' ').trim()] ?? null,
  callDate: cleanDate, callTime: cleanTime,
  // Compared as printed: $125.00 and 125 are treated as different on purpose. "N/A" only makes sense without a COD.
  codAmount: (s, type) => (/^\$?\d{1,3}(?:,?\d{3})*(?:\.\d{2})?$/.test(s) ? s : /^n\/?a$/i.test(s) && type === 'amendmentOnly' ? 'n/a' : null),
  recode: cleanFlag, advance: cleanFlag, billingChange: cleanFlag,
};

/** Encoded subject words, in case Gmail hands them over undecoded. */
const words = (s: string) => s.replace(/(\?=)\s+(?==\?)/g, '$1').replace(/=\?(utf-8|us-ascii|iso-8859-1|windows-1252)\?([bq])\?([^?\s]*)\?=/gi, (all, cs, enc, text) => {
  try {
    const bytes = enc.toLowerCase() === 'b' ? Buffer.from(text, 'base64') : Buffer.from(text.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_: string, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1');
    return new TextDecoder(cs, { fatal: true }).decode(bytes);
  } catch { return all; }
});
export function readSubject(raw: string): { text: string; forwarded: boolean } {
  let text = words(raw).replace(/\s+/g, ' ').trim(), forwarded = false;
  for (let m; (m = /^(?:\[external\]|(re|fw|fwd|automatic reply|auto(?:matic)?-?reply)\s*:)\s*/i.exec(text));) { if (/^fwd?$/i.test(m[1] ?? '')) forwarded = true; text = text.slice(m[0].length); }
  return { text, forwarded };
}
/** Delivery subjects can start with exactly "AIL::". Any other spelling is an unknown format and is held. It says nothing about who sent it. */
const AIL = 'AIL::';
export function subjectPolicy(text: string, id: FormId): string | null {
  const m = FORMS.find(f => f.id === id)!.subject.exec(id === 'delivery' && text.startsWith(AIL) ? text.slice(AIL.length) : text);
  return m ? cleanId(m[1]) : null;
}
