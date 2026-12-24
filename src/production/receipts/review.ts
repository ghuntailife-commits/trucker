// The private review list for one agent (T-030). It shows evidence and what is still unproved.
// It has no action: nothing here clears a MOD, asks for a retry, takes a payment, sends an email or changes credit.
import type { Fingerprint } from './access';
import { matchReply, submissions, verifyCase, type CaseLink, type CaseProof, type Match } from './match';
import { refOf, type Facet, type HoldCode, type ReceiptRecord, type Signal } from './types';

/** PROPOSED. Point out a Complete By date this many days ahead. */
export const DUE_SOON_DAYS = 3;

export interface ReplyView { ref: string; at: number; kind: 'policyIssueReply' | 'acknowledgment'; cod: Facet; amendment: Facet; signals: Signal[] }
export interface SubmissionView {
  ref: string; alsoIn: string[]; at: number; holds: HoldCode[]; conflict: boolean;
  /** Oldest first. Every reply is kept. */
  replies: ReplyView[];
  /** Separate on purpose: a COD can be in while an amendment is still open. */
  cod: Facet; amendment: Facet;
  /** Until this is verified, the replies are only possibly about the case. */
  link: CaseLink;
  /** From the proved MOD, never from an email. */
  completeBy: string | null; due: 'none' | 'later' | 'soon' | 'overdue';
  status: 'needsProof' | 'needsReview' | 'waitingForCarrier';
}
export interface HeldView { ref: string; at: number; kind: ReceiptRecord['kind']; holds: HoldCode[]; match: Match | null }
export interface ReviewList {
  audience: string;
  submissions: SubmissionView[]; held: HeldView[];
  reopenRequests: { ref: string; at: number }[];
  /** Automatic replies that quote no form. */
  notices: { ref: string; at: number }[];
  /** Gmail took the email. Whether it was delivered, noted in AWS or cleared is a different question. */
  questionnaires: { ref: string; at: number; attemptId: string }[];
}

/** Several replies, one requirement. Moving from outstanding to received is progress; going back is a conflict to look at. */
function combine(states: Facet[]): Facet {
  const said = states.filter(s => s !== 'notMentioned');
  if (!said.length) return 'notMentioned';
  if (said.includes('conflicting')) return 'conflicting';
  if (said.includes('unclear')) return 'unclear';
  for (let i = 1; i < said.length; i++) if (said[i] !== said[i - 1] && said[i] === 'outstanding') return 'conflicting';
  return said[said.length - 1];
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** `today` is the agent's own calendar day, YYYY-MM-DD. Records and proofs of other agents are ignored. */
export function reviewList(agentId: string, records: ReceiptRecord[], proofs: CaseProof[], today: string, fp: Fingerprint): ReviewList {
  const mine = [...new Map(records.filter(r => r.agentId === agentId).map(r => [refOf(r), r])).values()].sort((a, b) => a.at - b.at || (refOf(a) < refOf(b) ? -1 : 1));
  const out: ReviewList = { audience: agentId, submissions: [], held: [], reopenRequests: [], notices: [], questionnaires: [] };
  const linked = new Map<string, ReplyView[]>();
  for (const r of mine) {
    const ref = refOf(r), hold = (match: Match | null) => out.held.push({ ref, at: r.at, kind: r.kind, holds: r.holds, match });
    if (r.kind === 'deliveryCopy') continue;
    if (r.kind === 'policyIssueReply' || (r.kind === 'acknowledgment' && r.fields)) {
      const m = matchReply(r, mine);
      if (m.state !== 'candidate') { hold(m); continue; }
      const f = r.kind === 'policyIssueReply' ? r.facets : null;
      linked.set(m.copy!, [...(linked.get(m.copy!) ?? []), { ref, at: r.at, kind: r.kind, cod: f?.cod ?? 'notMentioned', amendment: f?.amendment ?? 'notMentioned', signals: f?.signals ?? [] }]);
    } else if (r.holds.length || r.kind === 'unknown' || r.kind === 'forwarded') hold(null);
    else if (r.kind === 'reopenRequest') out.reopenRequests.push({ ref, at: r.at });
    else if (r.kind === 'acknowledgment') out.notices.push({ ref, at: r.at });
    else if (r.attemptId) out.questionnaires.push({ ref, at: r.at, attemptId: r.attemptId });
  }
  for (const s of submissions(mine)) {
    const ref = refOf(s.copy), replies = linked.get(ref) ?? [], link = verifyCase(s.copy, s.refs, proofs, fp);
    const cod = combine(replies.map(r => r.cod)), amendment = combine(replies.map(r => r.amendment));
    const completeBy = link.verified ? link.completeBy : null, left = completeBy ? days(today, completeBy) : NaN;
    const due = !Number.isFinite(left) ? 'none' : left < 0 ? 'overdue' : left <= DUE_SOON_DAYS ? 'soon' : 'later';
    const open = [cod, amendment].some(x => x === 'outstanding' || x === 'unclear' || x === 'conflicting') || replies.some(r => r.signals.includes('documentsRequested'));
    out.submissions.push({ ref, alsoIn: s.refs.filter(x => x !== ref), at: s.copy.at, holds: s.copy.holds, conflict: s.conflict, replies, cod, amendment, link, completeBy, due,
      status: s.copy.holds.length || s.conflict ? 'needsReview' : !link.verified ? 'needsProof' : open || due === 'soon' || due === 'overdue' ? 'needsReview' : 'waitingForCarrier' });
  }
  return out;
}
