// Which submission is a reply about, and has a person proved which case that is? (T-030)
// Works only on stored fingerprints, over every copy the agent may see, so arrival order can't change the answer.
import { cleanId, cleanName } from './form';
import type { Fingerprint } from './access';
import { FIELDS, refOf, type Field, type ReceiptRecord } from './types';

export type MatchState =
  | 'candidate'       // exactly one submission has the same ten values. A possible link, never proof of anything
  | 'ambiguous'       // more than one fits, including identical repeats
  | 'incomplete'      // something is missing or unreadable on one side
  | 'conflict'        // one email arrived twice with different contents
  | 'copyAfterReply'  // the only fit was sent after the reply
  | 'noMatch' | 'held';
export interface Match { reply: string; state: MatchState; copy: string | null; fits: string[]; differs: Field[] }

function compare(a: ReceiptRecord, b: ReceiptRecord) {
  const differs: Field[] = [], unknown: Field[] = [];
  for (const f of FIELDS) {
    const x = a.fields?.[f], y = b.fields?.[f];
    if (!x || !y || !('fp' in x) || !('fp' in y)) unknown.push(f); else if (x.fp !== y.fp) differs.push(f);
  }
  return { differs, unknown };
}

/** One submission can be delivered to two of the agent's mailboxes. The same mailbox twice is two submissions. */
export function submissions(records: ReceiptRecord[]): { copy: ReceiptRecord; refs: string[]; conflict: boolean }[] {
  const out: { copy: ReceiptRecord; members: ReceiptRecord[]; conflict: boolean }[] = [];
  const copies = records.filter(r => r.kind === 'deliveryCopy').sort((a, b) => a.at - b.at || (refOf(a) < refOf(b) ? -1 : 1));
  for (const r of copies) {
    const same = r.mailFp ? out.find(s => s.copy.mailFp === r.mailFp && !s.members.some(m => m.mailboxId === r.mailboxId)) : undefined;
    if (!same) { out.push({ copy: r, members: [r], conflict: false }); continue; }
    same.members.push(r);
    if (JSON.stringify([same.copy.fields, same.copy.sourceId]) !== JSON.stringify([r.fields, r.sourceId])) same.conflict = true;
  }
  return out.map(s => ({ copy: s.copy, refs: s.members.map(refOf), conflict: s.conflict }));
}

export function matchReply(reply: ReceiptRecord, records: ReceiptRecord[]): Match {
  const none = (state: MatchState, fits: string[] = [], differs: Field[] = []): Match => ({ reply: refOf(reply), state, copy: null, fits, differs });
  if (!reply.fields || reply.holds.some(h => h !== 'missingField' && h !== 'unreadableField')) return none('held');
  const all = submissions(records.filter(r => r.agentId === reply.agentId)).map(s => ({ ...s, ...compare(s.copy, reply) }));
  // A copy with an unreadable field might be the one, so it counts against a clean match.
  const fits = all.filter(s => !s.differs.length), refs = fits.map(s => refOf(s.copy));
  if (!fits.length) {
    const samePolicy = all.filter(s => !s.differs.includes('policyNumber') && !s.unknown.includes('policyNumber'));
    return none('noMatch', [], samePolicy.length === 1 ? samePolicy[0].differs : []);
  }
  if (fits.length > 1) return none('ambiguous', refs);
  const [only] = fits;
  if (only.conflict) return none('conflict', refs);
  if (only.unknown.length) return none('incomplete', refs);
  if (only.copy.holds.length) return none('held', refs);
  if (only.copy.at > reply.at) return none('copyAfterReply', refs);
  return { reply: refOf(reply), state: 'candidate', copy: refs[0], fits: refs, differs: [] };
}

// ---------- Independent verification ----------

/** Where the proof came from. An email, a label or the mailbox itself is not on this list on purpose. */
export type ProofSource = 'impact' | 'aws' | 'agentConfirmed';
interface Proof { copy: string; source: ProofSource; evidenceRef: string; by: string; at: number; policyNumber: string }
export type CaseProof =
  | Proof & { about: 'insured'; insured: string; insuredId: string }
  | Proof & { about: 'writer'; agentNumber: string; writerId: string }
  | Proof & { about: 'mod'; modId: string; revision: number; attemptId: string; insuredId: string; writerId: string; completeBy: string | null };
export type ProofProblem = 'insuredMissing' | 'writerMissing' | 'modMissing' | 'insuredDiffers' | 'writerDiffers' | 'policyDiffers' | 'modDiffers' | 'conflictingProof' | 'incompleteProof';
export type CaseLink = { verified: true; modId: string; revision: number; attemptId: string; completeBy: string | null } | { verified: false; problems: ProofProblem[] };

const SOURCES: ProofSource[] = ['impact', 'aws', 'agentConfirmed'];

/** All three have to be proved separately, for this exact submission, and agree with the form and with each other. */
export function verifyCase(copy: ReceiptRecord, refs: string[], proofs: CaseProof[], fp: Fingerprint): CaseLink {
  const problems = new Set<ProofProblem>(), mine = proofs.filter(p => refs.includes(p.copy));
  const has = (f: Field, value: string | null) => { const s = copy.fields?.[f]; return value != null && !!s && 'fp' in s && s.fp === fp(f, value); };
  const pick = <K extends CaseProof['about']>(about: K, missing: ProofProblem) => {
    const found = mine.filter((p): p is Extract<CaseProof, { about: K }> => p.about === about);
    if (!found.length) { problems.add(missing); return null; }
    if (found.some(p => !SOURCES.includes(p.source) || !p.evidenceRef.trim() || !p.by.trim() || !(p.at > 0))) problems.add('incompleteProof');
    const said = ({ copy: _c, source: _s, evidenceRef: _e, by: _b, at: _a, ...rest }: CaseProof) => JSON.stringify(rest, Object.keys(rest).sort());
    if (new Set(found.map(said)).size > 1) problems.add('conflictingProof');
    if (found.some(p => !has('policyNumber', cleanId(p.policyNumber)))) problems.add('policyDiffers');
    return found[0];
  };
  const insured = pick('insured', 'insuredMissing'), writer = pick('writer', 'writerMissing'), mod = pick('mod', 'modMissing');
  if (insured && (!insured.insuredId.trim() || !has('insured', cleanName(insured.insured)))) problems.add('insuredDiffers');
  if (writer && (!writer.writerId.trim() || !has('agentNumber', cleanId(writer.agentNumber)))) problems.add('writerDiffers');
  if (mod) {
    if (!mod.modId.trim() || !mod.attemptId.trim() || !Number.isInteger(mod.revision) || mod.revision < 1) problems.add('incompleteProof');
    if ((insured && mod.insuredId !== insured.insuredId) || (writer && mod.writerId !== writer.writerId)) problems.add('modDiffers');
  }
  // One MOD attempt can't be the proof for two different submissions.
  if (mod && proofs.some(p => p.about === 'mod' && !refs.includes(p.copy) && p.attemptId === mod.attemptId)) problems.add('conflictingProof');
  return problems.size || !mod ? { verified: false, problems: [...problems] } : { verified: true, modId: mod.modId, revision: mod.revision, attemptId: mod.attemptId, completeBy: mod.completeBy };
}
