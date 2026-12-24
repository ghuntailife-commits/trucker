// Turns one verified message into the record Dispatch would keep (T-030). Everything read off the page ends here.
import type { Fingerprint } from './access';
import { storeFields } from './access';
import { readBody, type Line } from './body';
import { findForms, readSubject, subjectPolicy, type FoundForm } from './form';
import { headersOf, type GmailMessage } from './gmail';
import type { TrustedSource } from './sender';
import { FIELDS, type Facet, type Facets, type HoldCode, type Kind, type ReceiptRecord, type Scope, type Signal } from './types';

const HOLD_FOR = { missing: 'missingField', repeated: 'repeatedField', unreadable: 'unreadableField' } as const;

/** What one version of the body (plain or HTML) says. */
interface Reading { kind: Kind; form: FoundForm | null; holds: HoldCode[]; facets: Facets | null }

function readLines(lines: Line[], automatic: boolean): Reading {
  const forms = findForms(lines), now = forms.filter(f => !f.quoted), old = forms.filter(f => f.quoted);
  const none: Reading = { kind: 'unknown', form: null, holds: ['noForm'], facets: null };
  // The same form quoted twice down a long thread is one form. Two different ones are not.
  const distinct = [...new Map((now.length ? now : old).map(f => [JSON.stringify(f), f])).values()];
  const current = lines.filter(l => !l.quoted).map(l => l.text), says = facetsOf(current);
  const auto = automatic || current.some(t => /\b(?:this is an automated (?:message|response|reply)|do not reply to this (?:message|e-?mail))\b/i.test(t));
  if (!forms.length) return auto ? { ...none, kind: 'acknowledgment', holds: [] } : none;
  const many: HoldCode[] = distinct.length > 1 || (now.length > 0 && old.length > 0) ? ['multipleForms'] : [];
  const form = distinct[0];
  if (now.length) return { kind: form.id === 'reopen' ? 'reopenRequest' : 'deliveryCopy', form, holds: many, facets: null };
  // An automatic reply can quote the form too. It proves the email arrived and nothing about the case.
  if (auto) return { kind: 'acknowledgment', form, holds: many, facets: null };
  if (form.id === 'reopen') return { ...none, holds: ['noForm'] };
  return { kind: 'policyIssueReply', form, holds: current.some(Boolean) ? many : [...many, 'noCurrentText'], facets: says };
}
/** Do the plain and HTML versions tell different stories? A plain version often loses a table's layout, so a field it merely lacks is fine. */
function contradict(plain: Reading, html: Reading): boolean {
  if (!plain.form) return false;
  if (!html.form || plain.kind !== html.kind || JSON.stringify(plain.facets) !== JSON.stringify(html.facets)) return true;
  const a = plain.form.fields, b = html.form.fields;
  return !!a && !!b && FIELDS.some(f => { const x = a[f], y = b[f]; return (x.ok && (!y.ok || x.value !== y.value)) || (!x.ok && x.problem === 'repeated'); });
}

/** `source` must already have passed checkSender. Null = this agent may not see it (another writer's form), so nothing is kept. */
export function readMessage(m: GmailMessage, source: TrustedSource, scope: Scope, writerNumbers: string[], fp: Fingerprint): ReceiptRecord | null {
  const mailId = headersOf(m.payload, 'Message-ID');
  const base: ReceiptRecord = { ...scope, messageId: m.id, at: m.at, kind: 'unknown', sourceId: source.id, holds: [], fields: null, facets: null, attemptId: null,
    mailFp: mailId.length === 1 && mailId[0].trim() ? fp('mail', mailId[0].trim()) : null };
  const body = readBody(m.payload);
  if (!body.ok) return { ...base, holds: [body.reason] };
  const subjects = headersOf(m.payload, 'Subject'), subject = readSubject(subjects.length === 1 ? subjects[0] : '');
  const auto = headersOf(m.payload, 'Auto-Submitted').some(v => /^\s*auto-replied/i.test(v)) || /^\s*(?:automatic|auto-?) ?reply/i.test(subjects[0] ?? '');
  const { plain, html } = body.body, a = plain && readLines(plain, auto), b = html && readLines(html, auto);
  // The HTML is what a person sees, so it leads.
  const r = b ?? a!;
  const holds = [...r.holds];
  if (a && b && contradict(a, b)) holds.push('partsDisagree');

  const fields = r.form?.fields ?? null;
  // Another writer's form is left out completely. Checked in both versions of the body.
  for (const x of [a, b]) { const n = x?.form?.fields?.agentNumber; if (n?.ok && !writerNumbers.some(w => w.trim().toUpperCase() === n.value)) return null; }
  if (body.body.forwarded || subject.forwarded) return { ...base, kind: 'forwarded', holds: ['forwarded'] };
  if (!source.roles.includes(r.kind) && r.kind !== 'unknown') holds.push('wrongSource');
  if (fields) {
    for (const f of FIELDS) { const v = fields[f]; if (!v.ok) holds.push(HOLD_FOR[v.problem]); }
    const inSubject = subjectPolicy(subject.text, 'delivery');
    if (!inSubject) holds.push('subjectPolicyMissing');
    else if (fields.policyNumber.ok && fields.policyNumber.value !== inSubject) holds.push('subjectPolicyDiffers');
  }
  return { ...base, kind: r.kind, holds: [...new Set(holds)], fields: fields && storeFields(fields, fp), facets: r.facets };
}

// ---------- What the current reply says ----------

const IFFY = /\?|\b(?:if|once|when|whether|unless|until|after|before|upon|should|would|could|may|might|will|assuming|provided)\b/i;
const NOT_NEEDED = /\b(?:no longer|not|isn't|aren't) (?:be )?(?:required|needed|necessary)\b|\bwaived\b/i;
const NEEDED = /\b(?:required|needed|needs?|outstanding|missing|awaiting|waiting (?:for|on)|still due)\b|\bplease (?:send|submit|provide|return|sign|obtain|upload)\b/i;
const GOT = /\breceived\b/i;
const NEGATIVE = /\b(?:not|never|no|cannot|without|unable)\b|n't\b/i;

function stateOf(clause: string): Facet {
  if (IFFY.test(clause)) return 'unclear';
  if (NOT_NEEDED.test(clause)) return GOT.test(clause) ? 'unclear' : 'notRequired';
  const got = GOT.test(clause), need = NEEDED.test(clause), no = NEGATIVE.test(clause);
  if (got && no) return 'outstanding';
  if (got && need) return 'unclear';
  if (got) return 'received';
  return need && !no ? 'outstanding' : 'unclear';
}

/** Read only the new text of a reply. Fixed wording only: anything conditional, negated twice or unfamiliar is "unclear". */
export function facetsOf(lines: string[]): Facets {
  // Far longer than any real reply, so a person reads it.
  if (lines.reduce((n, l) => n + l.length + 1, 0) > 20_000) return { cod: 'unclear', amendment: 'unclear', signals: [] };
  // Join a line that was only wrapped, then split into clauses.
  const text = lines.reduce((acc, l) => (!l ? `${acc}\n` : acc && !acc.endsWith('\n') && /^[a-z]/.test(l) ? `${acc} ${l}` : `${acc}\n${l}`), '');
  const clauses = text.replace(/\bc\.\s?o\.\s?d\b\.?/gi, 'COD').replace(/\u2019/g, "'").split(/(?<=[.!?])\s+|[;\n]+/)
    .flatMap(s => s.split(/,?\s+(?:but|however|although|though|while|yet)\b,?\s*/i)).flatMap(splitPair).map(s => s.trim()).filter(Boolean);
  const read = (topic: RegExp): Facet => {
    const states = new Set(clauses.filter(c => topic.test(c)).map(stateOf));
    if (!states.size) return 'notMentioned';
    if (states.size === 1) return [...states][0];
    return states.has('unclear') ? 'unclear' : 'conflicting';
  };
  const plainSaid = (re: RegExp) => clauses.some(c => re.test(c) && !IFFY.test(c) && !NEGATIVE.test(c));
  const signals: Signal[] = [];
  if (plainSaid(/\b(?:routed|forwarded|sent|assigned|referred)\b.*\b(?:review|underwriting|underwriter)\b/i)) signals.push('routedForReview');
  if (plainSaid(/\bplease (?:send|submit|provide|return|upload|attach)\b/i)) signals.push('documentsRequested');
  if (plainSaid(/\b(?:has|have) been processed\b|\bprocessing (?:is |has been )?(?:complete|completed|confirmed)\b/i)) signals.push('processingConfirmed');
  return { cod: read(/\bCOD\b/i), amendment: read(/\bamendment\b/i), signals };
}
/** "COD received and amendment still required" is two statements. "COD and amendment received" is one about both. */
function splitPair(s: string): string[] {
  if (!/\bCOD\b/i.test(s) || !/\bamendment\b/i.test(s)) return [s];
  const parts = s.split(/,\s*(?:and\s+)?|\s+and\s+/i);
  const whole = (p: string) => /\b(?:COD|amendment)\b/i.test(p) && (GOT.test(p) || NEEDED.test(p) || NOT_NEEDED.test(p));
  return parts.length === 2 && parts.every(whole) ? parts : [s];
}
