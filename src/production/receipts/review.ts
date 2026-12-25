// The private review list for one agent (T-030). It shows evidence and what is still unproved.
// It has no action: nothing here clears a MOD, asks for a retry, takes a payment, sends an email or changes credit.
import type { Fingerprint, Viewer } from './access';
import { competing, isDay, matchReply, submissions, verifyCase, type CaseLink, type CaseProof, type Match } from './match';
import { refOf, showsWriter, type Facet, type HoldCode, type ReceiptRecord, type Signal } from './types';

/** PROPOSED. Point out a Complete By date this many days ahead. */
export const DUE_SOON_DAYS = 3;

export interface ReplyView { ref: string; at: number; kind: 'policyIssueReply' | 'acknowledgment'; cod: Facet; amendment: Facet; signals: Signal[] }
export interface SubmissionView {
  ref: string; alsoIn: string[]; at: number;
  /** From every copy of this email together. Any hold keeps the case unproved. */
  holds: HoldCode[]; conflict: boolean; evidence: { ref: string; holds: HoldCode[] }[];
  /** Oldest first. Every reply is kept. */
  replies: ReplyView[];
  /** Replies that could be about this one but are held, so what they say isn't counted. */
  heldReplies: string[];
  /** Separate on purpose: a COD can be in while an amendment is still open. */
  cod: Facet; amendment: Facet;
  /** Until this is verified, the replies are only possibly about the case. */
  link: CaseLink;
  /** The earliest date any MOD proof gives, also while the case is unproved. Never from an email. */
  completeBy: string | null;
  /** "unreadable" means a date was given that Dispatch can't use, so it may already be late. */
  due: 'none' | 'later' | 'unreadable' | 'soon' | 'overdue';
  status: 'needsProof' | 'needsReview' | 'waitingForCarrier';
}
export interface HeldView { ref: string; at: number; kind: ReceiptRecord['kind']; holds: HoldCode[]; match: Match | null }
export interface ReviewList {
  audience: string;
  submissions: SubmissionView[]; held: HeldView[];
  /** Only once the insured, writer and MOD are proved. Until then they are held, or quarantined if no writer is shown. */
  reopenRequests: { ref: string; at: number; modId: string; revision: number }[];
  /** Automatic replies that quote no form. */
  notices: { ref: string; at: number }[];
  /** Gmail took the email. Whether it was delivered, noted in AWS or cleared is a different question. */
  questionnaires: { ref: string; at: number; attemptId: string }[];
  /** Forms that don't show this agent's writer number. Only counted: they may be somebody else's. */
  quarantined: number;
}

/** Several replies, one requirement. Moving from outstanding to received is progress. Going back, or a receipt after a rejection, is for a person. */
function combine(states: Facet[]): Facet {
  const said = states.filter(s => s !== 'notMentioned');
  if (!said.length) return 'notMentioned';
  if (said.includes('conflicting')) return 'conflicting';
  if (said.includes('rejected')) return said[said.length - 1] === 'rejected' ? 'rejected' : 'conflicting';
  if (said.includes('unclear')) return 'unclear';
  for (let i = 1; i < said.length; i++) if (said[i] !== said[i - 1] && said[i] === 'outstanding') return 'conflicting';
  return said[said.length - 1];
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

function dueOf(proofs: CaseProof[], today: string): { completeBy: string | null; due: SubmissionView['due'] } {
  const given = proofs.flatMap(p => (p.about === 'mod' && p.completeBy !== null ? [p.completeBy as unknown] : [])), good = given.filter(isDay).sort();
  const completeBy = good[0] ?? null;
  if (given.length && !isDay(today)) return { completeBy, due: 'unreadable' };
  const left = completeBy ? days(today, completeBy) : Infinity;
  if (left < 0) return { completeBy, due: 'overdue' };
  if (left <= DUE_SOON_DAYS) return { completeBy, due: 'soon' };
  return { completeBy, due: good.length < given.length ? 'unreadable' : completeBy ? 'later' : 'none' };
}
const OPEN: Facet[] = ['outstanding', 'rejected', 'unclear', 'conflicting'];

/**
 * `viewer` comes from viewerFor, so only records read under a consent that is live right now are used. `today` is the agent's own
 * calendar day, YYYY-MM-DD. Records and proofs of other agents, or of an older consent, are ignored completely.
 */
export function reviewList(viewer: Viewer, records: ReceiptRecord[], proofs: CaseProof[], today: string, fp: Fingerprint): ReviewList {
  const mine = [...new Map(records.filter(r => r.agentId === viewer.agentId && viewer.grantKeys.includes(r.grantKey)).map(r => [refOf(r), r])).values()].sort((a, b) => a.at - b.at || (refOf(a) < refOf(b) ? -1 : 1));
  const shown = new Set(mine.filter(r => !r.fields || showsWriter(r)).map(refOf)), known = new Set(mine.map(refOf)), own = proofs.filter(p => known.has(p.copy));
  const out: ReviewList = { audience: viewer.agentId, submissions: [], held: [], reopenRequests: [], notices: [], questionnaires: [], quarantined: mine.length - shown.size };
  const linked = new Map<string, ReplyView[]>(), maybe = new Map<string, string[]>();
  for (const r of mine) {
    const ref = refOf(r), hold = (match: Match | null, holds = r.holds) => {
      for (const f of match?.fits ?? []) maybe.set(f, [...(maybe.get(f) ?? []), ref]);
      if (shown.has(ref)) out.held.push({ ref, at: r.at, kind: r.kind, holds, match: match && { ...match, fits: match.fits.filter(f => shown.has(f)) } });
    };
    if (r.kind === 'deliveryCopy') continue;
    if (r.kind === 'policyIssueReply' || (r.kind === 'acknowledgment' && r.fields)) {
      const m = matchReply(r, mine);
      if (m.state !== 'candidate') { hold(m); continue; }
      const f = r.kind === 'policyIssueReply' ? r.facets : null;
      linked.set(m.copy!, [...(linked.get(m.copy!) ?? []), { ref, at: r.at, kind: r.kind, cod: f?.cod ?? 'notMentioned', amendment: f?.amendment ?? 'notMentioned', signals: f?.signals ?? [] }]);
    } else if (r.holds.length || r.kind === 'unknown' || r.kind === 'forwarded') hold(null);
    else if (r.kind === 'reopenRequest') {
      const link = verifyCase(r, [ref], own, fp);
      if (link.verified && showsWriter(r)) out.reopenRequests.push({ ref, at: r.at, modId: link.modId, revision: link.revision }); else hold(null, ['caseUnproven']);
    } else if (r.kind === 'acknowledgment') out.notices.push({ ref, at: r.at });
    else if (r.attemptId) out.questionnaires.push({ ref, at: r.at, attemptId: r.attemptId });
  }
  const all = submissions(mine);
  for (const s of all) {
    const ref = refOf(s.copy);
    if (!s.refs.some(x => shown.has(x))) continue;
    const holds: HoldCode[] = competing(s, all).length ? [...s.copy.holds, 'competingCopy'] : s.copy.holds;
    const replies = linked.get(ref) ?? [], heldReplies = (maybe.get(ref) ?? []).filter(x => shown.has(x)), link = verifyCase({ ...s.copy, holds }, s.refs, own, fp);
    const cod = combine(replies.map(r => r.cod)), amendment = combine(replies.map(r => r.amendment));
    const { completeBy, due } = dueOf(own.filter(p => s.refs.includes(p.copy)), today);
    const review = holds.length > 0 || s.conflict || due === 'soon' || due === 'overdue' || due === 'unreadable' || (!link.verified && link.problems.includes('conflictingProof'));
    const open = OPEN.includes(cod) || OPEN.includes(amendment) || maybe.has(ref) || replies.some(r => r.signals.includes('documentsRequested'));
    out.submissions.push({ ref, alsoIn: s.refs.filter(x => x !== ref), at: s.copy.at, holds, conflict: s.conflict, evidence: s.evidence.filter(e => shown.has(e.ref)), replies, heldReplies, cod, amendment, link, completeBy, due,
      status: review ? 'needsReview' : !link.verified ? 'needsProof' : open ? 'needsReview' : 'waitingForCarrier' });
  }
  return out;
}
