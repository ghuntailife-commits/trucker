// Turns one verified message into the record Dispatch would keep (T-030). Everything read off the page ends here.
import type { Fingerprint } from './access';
import { storeFields } from './access';
import { readBody, type Line } from './body';
import { findForms, neededOn, noFields, readSubject, subjectPolicy, type FoundForm } from './form';
import { headersOf, type GmailMessage } from './gmail';
import type { TrustedSource } from './sender';
import { FIELDS, type Facet, type Facets, type GrantScope, type HoldCode, type Kind, type ReceiptRecord, type Signal } from './types';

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
  if (form.id === 'reopen') return { ...none, form };
  return { kind: 'policyIssueReply', form, holds: current.some(Boolean) ? many : [...many, 'noCurrentText'], facets: says };
}
/** Do the plain and HTML versions tell different stories? A plain version often loses a table's layout, so a field it merely lacks is fine. */
function contradict(plain: Reading, html: Reading): boolean {
  if (!plain.form) return false;
  if (!html.form || plain.kind !== html.kind || JSON.stringify(plain.facets) !== JSON.stringify(html.facets)) return true;
  const a = plain.form.fields, b = html.form.fields;
  return FIELDS.some(f => { const x = a[f], y = b[f]; return (x.ok && (!y.ok || x.value !== y.value)) || (!x.ok && x.problem === 'repeated'); });
}

/** `source` must already have passed checkSender. Null = this agent may not see it (another writer's form), so nothing is kept. */
export function readMessage(m: GmailMessage, source: TrustedSource, scope: GrantScope, writerNumbers: string[], fp: Fingerprint): ReceiptRecord | null {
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

  // A subject that only names a reopen request says nothing about whose it is. Empty fields keep it quarantined.
  const fields = r.form?.fields ?? (r.kind === 'unknown' && subjectPolicy(subject.text, 'reopen') ? noFields() : null);
  // Another writer's form is left out completely. Checked in both versions of the body.
  for (const x of [a, b]) { const n = x?.form?.fields.agentNumber; if (n?.ok && !writerNumbers.some(w => w.trim().toUpperCase() === n.value)) return null; }
  if (body.body.forwarded || subject.forwarded) return { ...base, kind: 'forwarded', holds: ['forwarded'] };
  if (!source.roles.includes(r.kind) && r.kind !== 'unknown') holds.push('wrongSource');
  if (r.form && fields) {
    for (const f of neededOn(r.form.id)) { const v = fields[f]; if (!v.ok) holds.push(HOLD_FOR[v.problem]); }
    const inSubject = subjectPolicy(subject.text, r.form.id);
    if (!inSubject) holds.push('subjectPolicyMissing');
    else if (fields.policyNumber.ok && fields.policyNumber.value !== inSubject) holds.push('subjectPolicyDiffers');
  }
  return { ...base, kind: r.kind, holds: [...new Set(holds)], fields: fields && storeFields(fields, fp), facets: r.facets };
}

// ---------- What the current reply says ----------
// "Received" and "not required" are the only two answers that look finished, so both need a plain positive sentence about that
// exact document and nothing else in it. Every other wording leaves the requirement open or unclear.

const IFFY = /\?|\b(?:if|once|when|whether|unless|until|after|before|upon|should|would|could|may|might|will|assuming|provided|doubt|think|believe|neither|nor)\b/i;
const REJECT = /\b(?:reject(?:ed|ion)|declined|denied|refused|void(?:ed)?|invalid|unacceptable|insufficient|bounced|returned (?:unsigned|unpaid|because|due)|(?:not|never)(?: been| be)? (?:accepted|acceptable|approved|valid))\b|n't(?: been| be)? (?:accepted|acceptable|approved|valid)\b/i;
const NEGATED_REJECT = /(?:\b(?:not|never|no longer)|n't)(?: been| be)? (?:rejected|declined|denied|refused|void(?:ed)?|invalid|unacceptable|insufficient)\b/i;
const NEEDED = /\b(?:required|needed|needs?|outstanding|missing|awaiting|waiting (?:for|on)|still due)\b|\bplease (?:send|submit|provide|return|sign|obtain|upload)\b/i;
const GOT = /\breceived\b/i;
const NEGATIVE = /\b(?:not|never|no|cannot|without|unable)\b|n't\b/i;
/** Takes back something said elsewhere in the same reply. */
const TAKEN_BACK = /\b(?:disregard|correction|corrected|in error|by mistake|mistaken(?:ly)?|retract(?:ed)?|ignore (?:my|the|our) (?:last|previous|earlier))\b/i;

const ONE = "(?:(?:the|your|a|an|his|her|their|this|both the) )?(?:signed )?(?:COD|amendment)(?: (?:that |which )?you (?:sent|submitted|provided|mailed|faxed|e-?mailed|uploaded))?";
const DOCS = `(?:both )?${ONE}(?: and ${ONE})?`;
const NOW = '(?: now| already| just)?';
const END = '(?: today| yesterday| and (?:is|are) (?:now )?on file)?(?:,? thank you)?[.!]*$';
const LEAD = '^(?:(?:hi|hello|thanks|thank you),? )?';
const RECEIVED = [new RegExp(`${LEAD}${DOCS}(?: (?:was|were|is|are|has been|have been))?${NOW} received${END}`, 'i'), new RegExp(`${LEAD}(?:we|i)(?: have|'ve)?${NOW} received ${DOCS}${END}`, 'i')];
const DROPPED = [new RegExp(`${LEAD}${DOCS} (?:is|are) (?:no longer|not) (?:required|needed|necessary)${END}`, 'i'), new RegExp(`${LEAD}${DOCS} (?:was|were|is|are|has been|have been) waived${END}`, 'i'), new RegExp(`${LEAD}we no longer need ${DOCS}${END}`, 'i')];
const REFUSED = new RegExp(`${LEAD}${DOCS} (?:was|were|is|are|has been|have been) (?:not (?:accepted|approved)|rejected|declined|denied)${END}`, 'i');

const ROUTED = /\b(?:routed|forwarded|sent|assigned|referred)\b.*\b(?:review|underwriting|underwriter)\b/i, PROCESSED = /\b(?:has|have) been processed\b|\bprocessing (?:is |has been )?(?:complete|completed|confirmed)\b/i;
/**
 * Sentences that name no document but can stand next to "COD received" without casting doubt on it. "The document is illegible",
 * "wrong policy" or anything else not known here makes the receipt unclear: there is no complete list of ways to say it was no good.
 */
const HARMLESS = [/^(?:(?:many )?thanks?(?: you)?(?: (?:so|very) much| again)?(?: for your (?:email|patience|help|business))?|(?:best |kind |warm )?regards|sincerely|have a (?:great|good|nice) (?:day|evening|weekend|one))[,.!]*$/i,
  /^(?:phone|tel|fax|e-?mail|ext)?[:. ]*[\d() .+-]{7,}$/i, /^\S+@\S+$/];
const GREETING = /^(?:[Hh]i|[Hh]ello|[Dd]ear|[Gg]ood (?:[Mm]orning|[Aa]fternoon|[Ee]vening))(?:,? [A-Z][\w.'-]*){0,3}[,.!]*$/;
/** A name, a title or a department under the message: only capitalised words, and no full stop. */
const SIGNATURE = /^(?:[A-Z][\w'-]*\.?|&|of|and|the)(?:,? (?:[A-Z][\w'-]*|[A-Z]\.|&|of|and|the)){0,7}$/;
const TROUBLE = /\b(?:wrong|incorrect|illegible|incomplete|unsigned|unreadable|unusable|nsf|expired|missing|void|short|error|return(?:ed)?|duplicate|mismatch|pending|hold|on hold|new|again|different|other|actually|false|untrue|needed|required|fail(?:ed)?|refund(?:ed)?|reversed|cancel(?:led|ed)?)\b/i;

const COD = /\bCOD\b/i, AMENDMENT = /\bamendment\b/i;
const FINISHED: Facet[] = ['received', 'notRequired'];

function stateOf(clause: string): Facet {
  if (IFFY.test(clause)) return 'unclear';
  if (RECEIVED.some(r => r.test(clause))) return 'received';
  if (DROPPED.some(r => r.test(clause))) return 'notRequired';
  if (REFUSED.test(clause)) return 'rejected';
  // Two documents in a sentence that isn't one of the plain ones above: which one it means is a person's call.
  if (COD.test(clause) && AMENDMENT.test(clause)) return 'unclear';
  if (REJECT.test(clause)) return NEGATED_REJECT.test(clause) ? 'unclear' : 'rejected';
  if (NEGATIVE.test(clause)) return GOT.test(clause) !== /\bwaived\b/i.test(clause) ? 'outstanding' : 'unclear';
  return NEEDED.test(clause) && !GOT.test(clause) ? 'outstanding' : 'unclear';
}

/** Read only the new text of a reply. */
export function facetsOf(lines: string[]): Facets {
  // Far longer than any real reply, so a person reads it.
  if (lines.reduce((n, l) => n + l.length + 1, 0) > 20_000) return { cod: 'unclear', amendment: 'unclear', signals: [] };
  // Join a line that was only wrapped, then split into clauses.
  const text = lines.reduce((acc, l) => (!l ? `${acc}\n` : acc && !acc.endsWith('\n') && /^[a-z]/.test(l) ? `${acc} ${l}` : `${acc}\n${l}`), '');
  const clauses = text.replace(/\bc\.\s?o\.\s?d\b\.?/gi, 'COD').replace(/\u2019/g, "'").split(/(?<=[.!?])\s+|[;\n]+/)
    .flatMap(s => s.split(/,?\s+(?:but|however|although|though|while|yet)\b,?\s*/i)).flatMap(splitPair).map(s => s.trim()).filter(Boolean);
  const said = { cod: [] as Facet[], amendment: [] as Facet[] };
  let last: (keyof typeof said)[] = [];
  const all: (keyof typeof said)[] = ['cod', 'amendment'];
  let doubt = clauses.some(c => TAKEN_BACK.test(c));
  for (const c of clauses) {
    const instead = /^(.*?)\s+(?:instead of|rather than|in place of|in lieu of|without)\s+(.*)$/i.exec(c);
    // "COD received instead of the amendment": the first is judged by itself and the second is still open.
    const parts: [string, Facet | null][] = instead && about(instead[1]).length === 1 && about(instead[2]).length === 1 && about(instead[1])[0] !== about(instead[2])[0] ? [[instead[1], null], [instead[2], 'outstanding']] : [[c, null]];
    for (const [p, fixed] of parts) {
      const docs = about(p);
      if (docs.length) { last = docs; for (const d of docs) said[d].push(fixed ?? stateOf(p)); continue; }
      // "It was rejected." is about whatever came just before. An unattached rejection could be about anything.
      const points = /^(?:and )?(?:it|this|that|they|these|those|both|the (?:form|document|payment|request|signature)s?)\b/i.test(p);
      const both = /^(?:and )?(?:they|these|those|both|the \w+s)\b/i.test(p);
      if (REJECT.test(p)) for (const d of points && !both ? last : all.filter(x => said[x].length)) said[d].push(points && !IFFY.test(p) && !NEGATED_REJECT.test(p) ? 'rejected' : 'unclear');
      else if (points && (NEGATIVE.test(p) || NEEDED.test(p) || IFFY.test(p))) for (const d of last) said[d].push('unclear');
      else if (!harmless(p)) doubt = true;
    }
  }
  const settle = (states: Facet[]): Facet => {
    const s = new Set(doubt ? states.map(x => (FINISHED.includes(x) ? 'unclear' : x)) : states);
    if (!s.size) return 'notMentioned';
    if (s.size === 1) return [...s][0];
    return s.has('rejected') ? 'rejected' : s.has('unclear') ? 'unclear' : 'conflicting';
  };
  const plainSaid = (re: RegExp) => clauses.some(c => re.test(c) && isPlain(c));
  const signals: Signal[] = [];
  if (plainSaid(ROUTED)) signals.push('routedForReview');
  if (plainSaid(/\bplease (?:send|submit|provide|return|upload|attach)\b/i)) signals.push('documentsRequested');
  if (!doubt && plainSaid(PROCESSED)) signals.push('processingConfirmed');
  return { cod: settle(said.cod), amendment: settle(said.amendment), signals };
}
const isPlain = (c: string) => !IFFY.test(c) && !NEGATIVE.test(c) && !REJECT.test(c);
const harmless = (c: string) => HARMLESS.some(r => r.test(c)) || (isPlain(c) && !TROUBLE.test(c) && (GREETING.test(c) || SIGNATURE.test(c) || ROUTED.test(c) || PROCESSED.test(c)));
const about = (s: string): ('cod' | 'amendment')[] => [...(COD.test(s) ? ['cod' as const] : []), ...(AMENDMENT.test(s) ? ['amendment' as const] : [])];
/** "COD received and amendment still required" is two statements. "COD and amendment received" is one about both. */
function splitPair(s: string): string[] {
  if (about(s).length < 2) return [s];
  const parts = s.split(/,\s*(?:and\s+)?|\s+and\s+/i);
  const whole = (p: string) => about(p).length > 0 && (GOT.test(p) || NEEDED.test(p) || REJECT.test(p) || /\bwaived\b/i.test(p));
  return parts.length === 2 && parts.every(whole) ? parts : [s];
}
