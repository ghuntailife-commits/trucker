// Gmail production receipts (T-030). Off by default and connected to nothing: no route, job or screen imports this folder.
// Rules: PRODUCTION_DELIVERY_CHANNELS.md > ARC reply matching, on docs/dispatch-shared-context.
//   - Reading only. Nothing here can send, label, delete, download an attachment, clear a MOD, take a payment or change credit.
//   - Form values are compared while a message is being read, then dropped. What is kept is a keyed fingerprint per field.
//   - Anything missing, repeated, ambiguous or conflicting is held with a reason. It is never guessed.

/** The ten fields a reply's quoted form has to share with the submission it answers. */
export const FIELDS = ['policyNumber', 'agentNumber', 'insured', 'requestType', 'callDate', 'callTime', 'codAmount', 'recode', 'advance', 'billingChange'] as const;
export type Field = typeof FIELDS[number];
export type Problem = 'missing' | 'repeated' | 'unreadable';
/** A value read off the form. Lives only while one message is being read. */
export type FieldRead = { ok: true; value: string } | { ok: false; problem: Problem };
export type FormFields = Record<Field, FieldRead>;
/** The same thing as it is stored: a fingerprint instead of the value. */
export type StoredField = { fp: string } | { problem: Problem };
export type StoredFields = Record<Field, StoredField>;

export type Kind =
  | 'deliveryCopy'          // ARC's copy of a Submission of Delivery Requirements form: someone submitted, nothing more
  | 'policyIssueReply'      // a person at Policy Issue answered, quoting a form
  | 'acknowledgment'        // an automatic "we got your email"
  | 'reopenRequest'         // the separate Reopen Request form
  | 'questionnaireAccepted' // Gmail accepted a questionnaire Dispatch sent. Not delivered, not cleared
  | 'forwarded'
  | 'unknown';

export type HoldCode =
  | 'senderUnverified' | 'wrongSource' | 'forwarded' | 'noForm' | 'multipleForms' | 'missingField' | 'repeatedField' | 'unreadableField'
  | 'subjectPolicyMissing' | 'subjectPolicyDiffers' | 'partsDisagree' | 'noCurrentText' | 'unreadableBody' | 'bodyTooLarge'
  // Worked out while comparing records, never stored
  | 'copiesDisagree'   // one email arrived in two places and they don't say the same
  | 'competingCopy'    // another submission could be the same one
  | 'caseUnproven';

/** What a reply says about one requirement. COD and amendment are always tracked separately. */
export type Facet = 'notMentioned' | 'received' | 'outstanding' | 'rejected' | 'notRequired' | 'unclear' | 'conflicting';
export type Signal = 'routedForReview' | 'documentsRequested' | 'processingConfirmed';
export interface Facets { cod: Facet; amendment: Facet; signals: Signal[] }

/** One message as Dispatch would keep it. No addresses, subject, text, names, numbers or thread id. */
export interface ReceiptRecord {
  agentId: string; mailboxId: string;
  /** The exact consent it was read under. A new consent starts a new set of records. */
  grantKey: string;
  messageId: string;
  /** Gmail's own received time, not the Date header. */
  at: number;
  kind: Kind; sourceId: string | null; holds: HoldCode[];
  fields: StoredFields | null; facets: Facets | null;
  /** Fingerprint of the sender's Message-ID, only used to spot one email delivered to two mailboxes. */
  mailFp: string | null;
  /** questionnaireAccepted only: the send attempt it belongs to. */
  attemptId: string | null;
}

export interface Scope { agentId: string; mailboxId: string }
export interface GrantScope extends Scope { grantKey: string }
/** Names one message for one owner under one consent, so nothing said about it can be reused for somebody else. */
export const refOf = (r: GrantScope & { messageId: string }) => JSON.stringify([r.agentId, r.mailboxId, r.grantKey, r.messageId]);
export function readRef(ref: string): (GrantScope & { messageId: string }) | null {
  try {
    const a: unknown = JSON.parse(ref);
    return Array.isArray(a) && a.length === 4 && a.every(x => typeof x === 'string' && x) ? { agentId: a[0], mailboxId: a[1], grantKey: a[2], messageId: a[3] } : null;
  } catch { return null; }
}
/** The form itself shows a writing agent this owner may see. */
export const showsWriter = (r: ReceiptRecord) => !!r.fields && 'fp' in r.fields.agentNumber;
