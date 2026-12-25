// MOD letters and delivery (T-030). Fictional data only, used by the private Production preview. Rules: PRODUCTION_DELIVERY.md and
// PRODUCTION_WORKFLOWS.md on docs/dispatch-shared-context. Plain data in, plain data out: this file never reads a source,
// stores, sends, signs or pays. A person does every real step on the carrier's own screen.
//   - Only an explicit carrier outcome closes or reopens a MOD. Being listed again, or dropping off, never does.
//   - Rows and outcomes give the same answer in any order. Missing or conflicting evidence is held with a reason, never guessed.
//   - ICM credit is not modelled here at all, so nothing in this file can change it.
// Limits marked PROPOSED have not been decided by George.

// ---------- Settling plain queue rows ----------

/** The fields of an ActionItem that matter for settling. `revision` is optional because not every source gives one. */
export interface SettleRow {
  id: string; kind: string; source: string; openedAt: number; dueAt: number | null; seenAt: number; summary: string;
  clearedAt?: number | null; respondedAt?: number | null; missingSince?: number | null; revision?: number | null;
}
export type SettleReason = 'newerAfterClearance' | 'conflictingRows';

/**
 * One row per item for ONE deal, whatever order the rows came in. Explicit clearance beats any other copy of the same item.
 * A higher revision after clearance stays closed but is returned in `review`, so a person looks at it. Never call this with
 * rows from more than one deal: item ids are only unique within a policy.
 */
export function settleRows<T extends SettleRow>(rows: T[]): { rows: T[]; review: { id: string; reason: SettleReason }[] } {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = JSON.stringify([r.source, r.kind, r.id]);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const review: { id: string; reason: SettleReason }[] = [];
  const out = [...groups.values()].map(group => {
    const rev = (r: T) => r.revision ?? 0;
    const cleared = group.filter(r => r.clearedAt);
    const seenAt = Math.max(...group.map(r => r.seenAt));
    if (cleared.length) {
      const best = cleared.sort((a, b) => rev(b) - rev(a) || a.clearedAt! - b.clearedAt! || order(a, b))[0];
      if (group.some(r => rev(r) > rev(best))) review.push({ id: best.id, reason: 'newerAfterClearance' });
      return { ...best, seenAt };
    }
    const top = Math.max(...group.map(rev));
    const now = group.filter(r => rev(r) === top);
    if (new Set(now.map(r => JSON.stringify([r.dueAt, r.summary]))).size > 1) review.push({ id: now[0].id, reason: 'conflictingRows' });
    // Copies that disagree: keep the earliest deadline until someone checks.
    const best = now.sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.seenAt - a.seenAt || order(a, b))[0];
    // An answer counts for the version it was written for. A newer version starts unanswered.
    const responded = Math.max(0, ...now.map(r => r.respondedAt ?? 0));
    const listed = Math.max(...group.filter(r => r.missingSince == null || r.seenAt > r.missingSince).map(r => r.seenAt), -Infinity);
    return { ...best, seenAt, missingSince: stillMissing(group.map(r => r.missingSince ?? null), listed), respondedAt: responded || null };
  });
  return { rows: out, review };
}
/** Missing only if nothing has listed it since. Being on the list again, or on it at the same moment, wins. */
const stillMissing = (missing: (number | null)[], listedAt: number) => { const last = Math.max(...missing.map(m => m ?? -Infinity)); return Number.isFinite(last) && last > listedAt ? last : null; };
/** Last tie-break, so the result never depends on input order. `order(a, a)` is 0. */
const order = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); return x < y ? -1 : x > y ? 1 : 0; };

/** Settle one deal. Everything except `actions` is passed through untouched, including posted credit. Use settleRows to also show `review`. */
export const settleDeal = <A extends SettleRow, D extends { actions: A[] }>(d: D): D => ({ ...d, actions: settleRows(d.actions).rows });

// ---------- Identity ----------

/** A verified link between one insured and one policy. Policy number is text: leading zeros count. */
export interface PolicyLink {
  fictional: true; accountId: string; carrier: string; agentId: string; writerId: string; clientId: string;
  insuredId: string; insured: string; applicationId: string; policyNumber: string;
}

/** What the MOD asks for. 'unknown' and combined documents are held for a person. */
export type Need = 'note' | 'cod' | 'amendment' | 'codAndAmendment' | 'rt99' | 'unknown';

/** One reading of the MOD list. Null = the source did not say. */
export interface ModRow {
  fictional: true; type: 'row'; accountId: string; writerId: string; policyNumber: string | null; insured: string | null; modId: string | null;
  revision: number | null; issuedAt: number | null; seenAt: number;
  /** Carrier's own label (Assigned, Submitted, Completed...). Shown as is, never read as an outcome. */
  status: string | null;
  need: Need; rt99Offered: boolean; amountDueCents: number | null;
  /** Complete By is a calendar day, YYYY-MM-DD. */
  completeBy: string | null;
  summary: string; exposure: { period: string; cents: number } | null;
}

/** An explicit carrier decision about one MOD revision. The only thing that closes or reopens it. */
export interface CarrierOutcome {
  fictional: true; type: 'outcome'; kind: 'cleared' | 'denied' | 'correction'; accountId: string; writerId: string;
  policyNumber: string | null; insured: string | null; modId: string | null; revision: number | null; effectiveAt: number | null;
  evidenceRef: string; seenAt: number;
}

export interface Hold { code: string; detail: string }
const hold = (code: string, detail: string): Hold => ({ code, detail });

// ---------- Letters ----------

/** What was read off the letter. Tentative until it matches a MOD exactly. */
export interface LetterFields {
  carrier: string | null; writerId: string | null; policyNumber: string | null; insured: string | null; modId: string | null; revision: number | null;
  need: Need; amountDueCents: number | null; completeBy: string | null;
  pages: number; blankPages: number; duplicateFields: string[];
}
/** The original as received. Frozen, and checked against its digest before every approval and attempt. */
export interface LetterOriginal { readonly fictional: true; readonly digest: string; readonly contentBase64: string; readonly receivedAt: number; readonly by: string; readonly fields: Readonly<LetterFields> }

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const letterDigest = (l: Pick<LetterOriginal, 'contentBase64' | 'fields'>) => sha256(JSON.stringify([l.contentBase64, l.fields]));

export async function sealLetter(l: { fictional: true; bytes: Uint8Array; receivedAt: number; by: string; fields: LetterFields }): Promise<LetterOriginal> {
  let bin = '';
  for (const b of l.bytes) bin += String.fromCharCode(b);
  const contentBase64 = btoa(bin);
  const fields = Object.freeze({ ...l.fields, duplicateFields: Object.freeze([...l.fields.duplicateFields]) as unknown as string[] });
  return Object.freeze({ fictional: true, digest: await letterDigest({ contentBase64, fields }), contentBase64, receivedAt: l.receivedAt, by: l.by, fields });
}
/** At least one byte that isn't a space or a zero. */
const hasContent = (l: Pick<LetterOriginal, 'contentBase64'>) => /[^\s\0]/.test(atob(l.contentBase64));
export const letterIntact = async (l: LetterOriginal) => (await letterDigest(l)) === l.digest;

// ---------- Work on one MOD ----------

/** ARC delivery and the Impact note are separate steps, each with its own draft, approval, attempt and receipt. */
export type Step = 'arc' | 'impactNote';

export interface CodRequest {
  amountDueCents: number | null; clientAccepted: boolean;
  call: { numberCalled: string; at: number | null; reached: string; relationship: string };
  recode: boolean; recodeProof: 'authorizedPersonnel' | 'signedRequest' | null;
  bankChange: boolean; bankAuthorization: boolean;
}
export interface Draft { step: Step; round: string; version: number; destination: string; body: string; cod: CodRequest | null; by: string; at: number }
/** Good for one attempt on one case, one round and one draft version. */
export interface Approval { id: string; caseId: string; round: string; version: number; step: Step; fingerprint: string; by: string; at: number; expiresAt: number; usedBy: string | null }
export interface Receipt { channel: 'arc' | 'impact'; confirmationId: string; policyNumber: string; insured: string; modId: string | null; choice: string | null; amountDueCents: number | null; at: number }
/** 'started' and 'unknown' both mean it may have gone through. Neither can be retried until someone finds out. */
export interface Attempt {
  id: string; step: Step; round: string; approvalId: string; by: string; startedAt: number; amountDueCents: number | null;
  state: 'started' | 'unknown' | 'notDelivered' | 'receipted'; receipt: Receipt | null; finding: { by: string; at: number; evidenceRef: string } | null;
}
export interface Rt99Figures {
  originalPremiumCents: number | null; offeredPremiumCents: number | null; originalFaceCents: number | null; reducedFaceCents: number | null;
  optionalCoverage: string | null; completeBy: string | null; returnInstructions: string | null;
}
/** Everything a person needs for the optional RT99. The client decides and signs outside Dispatch. */
export interface Rt99Handoff {
  round: string; offer: Rt99Figures; letter: Rt99Figures; missing: string[]; differs: string[]; notes: string; preparedBy: string; at: number;
  election: 'undecided' | 'rt99' | 'declined'; signature: 'notCollected' | 'inReview' | 'reviewed';
}
/** A person finished a step on the carrier's side (amendment, RT99, combined). Not clearance. */
export interface Handled { round: string; document: 'amendment' | 'codAndAmendment' | 'rt99'; by: string; at: number; evidenceRef: string }

/** The amount changed after ARC took the first one, and the carrier said the first delivery still stands. For that amount only. */
export interface AmountCheck { round: string; confirmationId: string; amountDueCents: number | null; by: string; at: number; evidenceRef: string }

export interface ModCase {
  id: string; link: PolicyLink; modId: string; rows: ModRow[]; outcomes: CarrierOutcome[]; missingSince: number[];
  letters: LetterOriginal[]; drafts: Draft[]; approvals: Approval[]; attempts: Attempt[]; rt99: Rt99Handoff[]; handled: Handled[]; amountChecks: AmountCheck[];
}
export interface HeldEvidence { evidence: ModRow | CarrierOutcome; holds: Hold[] }
export interface ModBoard { agentId: string; links: PolicyLink[]; cases: ModCase[]; held: HeldEvidence[] }
export type Result = { ok: true; board: ModBoard } | { ok: false; holds: Hold[] };

export const emptyBoard = (agentId: string, links: PolicyLink[]): ModBoard => ({ agentId, links, cases: [], held: [] });

const sameName = (a: string | null, b: string | null) => !!a && !!b && tidy(a) === tidy(b);
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const isRevision = (n: number | null): n is number => Number.isInteger(n) && n! > 0;
const refuse = (...holds: Hold[]): Result => ({ ok: false, holds });
const findCase = (b: ModBoard, id: string) => b.cases.find(c => c.id === id);
const withCase = (b: ModBoard, c: ModCase): ModBoard => ({ ...b, cases: b.cases.map(x => (x.id === c.id ? c : x)) });
const accept = (b: ModBoard, c: ModCase): Result => ({ ok: true, board: withCase(b, c) });
const NO_CASE = hold('noCase', 'That MOD is not on this board.');

// ---------- Evidence in ----------

/** Find the one verified policy link this evidence is about, or say exactly why not. */
function placeLink(b: ModBoard, e: ModRow | CarrierOutcome): { link: PolicyLink } | { holds: Hold[] } {
  const missing = ([['policy number', e.policyNumber], ['insured', e.insured], ['MOD id', e.modId]] as const).filter(([, v]) => !v?.trim()).map(([n]) => n);
  if (missing.length) return { holds: [hold('missingIdentifier', `The source did not give: ${missing.join(', ')}.`)] };
  const policy = b.links.filter(l => l.accountId === e.accountId && l.writerId === e.writerId && l.policyNumber === e.policyNumber);
  if (!policy.length) return { holds: [hold('noVerifiedPolicy', 'No verified policy link for this account, writer and policy number.')] };
  const own = policy.filter(l => sameName(l.insured, e.insured));
  if (!own.length) return { holds: [hold('wrongInsured', 'The insured does not match the verified policy.')] };
  if (own.length > 1) return { holds: [hold('ambiguousInsured', 'More than one insured on this policy has that name.')] };
  if (own[0].agentId !== b.agentId) return { holds: [hold('otherAgent', 'This policy is assigned to another agent.')] };
  return { link: own[0] };
}

/** Add one reading or outcome. Repeats change nothing. Anything that can't be placed is held and tried again later. */
export function receive(b: ModBoard, e: ModRow | CarrierOutcome): ModBoard {
  const key = JSON.stringify(e);
  const rest = b.held.filter(h => JSON.stringify(h.evidence) !== key);
  const held = (holds: Hold[]): ModBoard => ({ ...b, held: [...rest, { evidence: e, holds }] });
  const placed = placeLink(b, e);
  // Another agent's MOD is left out completely, not even kept as held evidence.
  if ('holds' in placed) return placed.holds[0].code === 'otherAgent' ? b : held(placed.holds);
  const { link } = placed;
  const id = JSON.stringify([link.accountId, link.writerId, link.policyNumber, link.insuredId, e.modId]);
  const clash = b.cases.some(c => c.id !== id && c.modId === e.modId && c.link.policyNumber === link.policyNumber && c.link.accountId === link.accountId && c.link.writerId === link.writerId);
  if (clash) return held([hold('insuredConflict', 'This MOD is already tied to the other insured on the policy.')]);
  const c = findCase(b, id);
  if (e.type === 'outcome') {
    // An outcome can arrive before its row. Keep it until the row shows up.
    if (!c) return held([hold('outcomeWithoutMod', 'A decision arrived for a MOD that has not been seen yet.')]);
    return withCase({ ...b, held: rest }, c.outcomes.some(o => JSON.stringify(o) === key) ? c : { ...c, outcomes: [...c.outcomes, e] });
  }
  if (c) return withCase({ ...b, held: rest }, c.rows.some(r => JSON.stringify(r) === key) ? c : { ...c, rows: [...c.rows, e] });
  const made: ModCase = { id, link, modId: e.modId!, rows: [e], outcomes: [], missingSince: [], letters: [], drafts: [], approvals: [], attempts: [], rt99: [], handled: [], amountChecks: [] };
  const next = { ...b, held: rest, cases: [...b.cases, made] };
  return rest.filter(h => h.evidence.type === 'outcome').reduce((acc, h) => receive(acc, h.evidence), next);
}

/** The MOD was not on the latest list. Recorded for display. It never closes anything. */
export function recordMissing(b: ModBoard, caseId: string, at: number): ModBoard {
  const c = findCase(b, caseId);
  return c ? withCase(b, { ...c, missingSince: [...new Set([...c.missingSince, at])].sort((x, y) => x - y) }) : b;
}

// ---------- Where one MOD stands ----------

export interface Standing { closed: boolean; clearedAt: number | null; revision: number | null; round: string; row: ModRow; review: Hold[] }

const rowContent = (r: ModRow) => JSON.stringify([r.revision, r.issuedAt, r.need, r.rt99Offered, r.amountDueCents, r.completeBy, r.summary]);

/** Work it out from all evidence at once, so the order things arrived in cannot matter. */
export function standing(c: ModCase): Standing {
  const review: Hold[] = [];
  const dated = c.rows.filter(r => isRevision(r.revision));
  const topRow = dated.length ? Math.max(...dated.map(r => r.revision!)) : null;

  const valid = c.outcomes.filter(o => isRevision(o.revision) && o.effectiveAt != null && o.evidenceRef.trim());
  if (valid.length < c.outcomes.length) review.push(hold('incompleteOutcome', 'A decision is missing its revision, date or proof. It was not used.'));
  const rank = (o: CarrierOutcome) => [o.revision!, o.effectiveAt!] as const;
  const sorted = [...valid].sort((a, b) => rank(b)[0] - rank(a)[0] || rank(b)[1] - rank(a)[1] || order(a, b));
  let last: CarrierOutcome | null = null;
  for (let i = 0; i < sorted.length && !last;) {
    const same = sorted.filter(o => o.revision === sorted[i].revision && o.effectiveAt === sorted[i].effectiveAt);
    if (new Set(same.map(o => o.kind === 'cleared')).size === 1) last = same[0];
    // Two opposite decisions at the same moment: use neither, fall back to the last clear one.
    else { review.push(hold('conflictingOutcomes', 'Two decisions for the same revision and time disagree.')); i += same.length; }
  }

  let closed = last?.kind === 'cleared';
  if (closed) {
    const later = c.rows.filter(r => (isRevision(r.revision) ? r.revision > last!.revision! : r.issuedAt != null && r.issuedAt > last!.effectiveAt!));
    if (later.some(r => isRevision(r.revision) && r.issuedAt != null && r.issuedAt <= last!.effectiveAt!)) {
      closed = false;
      review.push(hold('clearanceForOlderRevision', 'The clearance names an older revision than the one already open.'));
    } else if (later.length) review.push(hold('newerRowAfterClearance', 'A newer version is listed after clearance. Confirm whether the carrier wants something new.'));
  }

  const reopened = last && last.kind !== 'cleared' ? last : null;
  const revision = Math.max(topRow ?? 0, reopened?.revision ?? 0) || null;
  const current = topRow != null ? dated.filter(r => r.revision === topRow) : c.rows;
  if (!closed) {
    if (topRow == null) review.push(hold('missingRevision', 'The source gives no revision for this MOD.'));
    else if (revision! > topRow) review.push(hold('missingRequirement', 'The carrier asked for a correction, but its new wording has not been read yet.'));
    if (new Set(current.map(rowContent)).size > 1) review.push(hold('conflictingRows', 'Two readings of the same revision disagree.'));
    const known = new Set(dated.map(r => rowContent({ ...r, revision: null })));
    if (topRow != null && c.rows.some(r => !isRevision(r.revision) && !known.has(rowContent({ ...r, revision: null }))))
      review.push(hold('unversionedRow', 'A reading without a revision says something different.'));
  }
  // If readings disagree, show the earliest deadline until someone checks.
  const row = [...current].sort((a, b) => (a.completeBy ?? '9999').localeCompare(b.completeBy ?? '9999') || b.seenAt - a.seenAt || order(a, b))[0];
  // Each explicit reopening is a new round of work: old drafts, approvals and note receipts don't count for it.
  const round = `r${revision ?? '?'}${reopened && reopened.revision === revision ? `@${reopened.effectiveAt}` : ''}`;
  return { closed, clearedAt: closed ? last!.effectiveAt : null, revision, round, row, review };
}

// ---------- Letters on a MOD ----------

/** Every way a letter can fail to be for this insured, policy, MOD and revision. Empty = exact match. */
export function letterHolds(c: ModCase, f: LetterFields): Hold[] {
  const s = standing(c), out: Hold[] = [];
  const missing = ([['carrier', f.carrier], ['writer', f.writerId], ['policy number', f.policyNumber], ['insured', f.insured], ['MOD id', f.modId], ['revision', f.revision]] as const)
    .filter(([, v]) => v == null || v === '').map(([n]) => n);
  if (missing.length) out.push(hold('missingIdentifier', `Not found on the letter: ${missing.join(', ')}.`));
  if (f.duplicateFields.length) out.push(hold('duplicateField', `Found more than once: ${f.duplicateFields.join(', ')}.`));
  if (f.pages < 1 || f.blankPages > 0) out.push(hold('blankPage', 'The letter has a blank or missing page.'));
  if (f.carrier && f.carrier !== c.link.carrier) out.push(hold('wrongCarrier', 'The letter is from another carrier.'));
  if (f.writerId && f.writerId !== c.link.writerId) out.push(hold('wrongWriter', 'The letter names another writing agent.'));
  if (f.policyNumber && f.policyNumber !== c.link.policyNumber) out.push(hold('wrongPolicy', 'The policy number is not this policy.'));
  if (f.insured && !sameName(f.insured, c.link.insured)) out.push(hold('wrongInsured', 'The insured on the letter is not this insured.'));
  if (f.modId && f.modId !== c.modId) out.push(hold('wrongMod', 'The letter is for a different MOD.'));
  if (f.revision != null && f.revision !== s.revision) out.push(hold('wrongRevision', `The letter is revision ${f.revision}. The open requirement is ${s.revision ?? 'unknown'}.`));
  if (f.need !== s.row.need) out.push(hold('changedNeed', 'The letter asks for something different from the MOD.'));
  if (f.amountDueCents !== s.row.amountDueCents) out.push(hold('changedAmount', 'The amount due differs from the MOD.'));
  if (f.completeBy !== s.row.completeBy) out.push(hold('changedDeadline', 'The Complete By date differs from the MOD.'));
  return out;
}

export async function attachLetter(b: ModBoard, caseId: string, letter: LetterOriginal): Promise<Result> {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  if (!(await letterIntact(letter))) return refuse(hold('originalChanged', 'The original no longer matches its digest.'));
  if (!hasContent(letter)) return refuse(hold('emptyLetter', 'The letter file is empty.'));
  const holds = letterHolds(c, letter.fields);
  if (holds.length) return refuse(...holds);
  if (c.letters.some(l => l.digest === letter.digest)) return { ok: true, board: b };
  if (c.letters.some(l => l.fields.revision === letter.fields.revision)) return refuse(hold('secondOriginal', 'A different original is already saved for this revision.'));
  return accept(b, { ...c, letters: [...c.letters, letter] });
}
export const currentLetter = (c: ModCase, s: Standing) => c.letters.find(l => hasContent(l) && l.fields.revision === s.revision && !letterHolds(c, l.fields).length) ?? null;

// ---------- Can this step go ahead? ----------

export const arcReceipt = (c: ModCase) => c.attempts.find(a => a.step === 'arc' && a.state === 'receipted')?.receipt ?? null;
const unresolved = (c: ModCase) => c.attempts.find(a => a.state === 'started' || a.state === 'unknown') ?? null;
/** ARC took one amount and the MOD now shows another, with nobody having settled it yet. */
function amountChanged(c: ModCase, s: Standing): boolean {
  const r = arcReceipt(c), due = s.row.amountDueCents;
  if (!r || s.closed || due === r.amountDueCents || (due == null && s.row.need !== 'cod')) return false;
  return !c.amountChecks.some(x => x.round === s.round && x.confirmationId === r.confirmationId && x.amountDueCents === due);
}
export const rt99Now = (c: ModCase, s: Standing) => c.rt99.find(h => h.round === s.round) ?? null;
const noteDone = (c: ModCase, s: Standing) => c.attempts.some(a => a.step === 'impactNote' && a.round === s.round && a.state === 'receipted');
const handledNow = (c: ModCase, s: Standing) => c.handled.some(h => h.round === s.round);

/** The one step Dispatch can help draft now. Null = a person finishes it on the carrier's side, or it's held. */
export function nextStep(c: ModCase): Step | null {
  const s = standing(c), h = rt99Now(c, s);
  if (s.closed || h?.election === 'undecided' || h?.election === 'rt99' || noteDone(c, s) || handledNow(c, s)) return null;
  if (s.row.need === 'note' || (s.row.need === 'rt99' && h?.election === 'declined')) return 'impactNote';
  if (s.row.need === 'cod') return arcReceipt(c) ? 'impactNote' : 'arc';
  return null;
}
export const destinationOf = (c: ModCase, step: Step) =>
  step === 'arc' ? 'ARC > Policy Issue > Submission of Delivery Requirements > C.O.D. Only' : `Impact > Conservation and MODs > ${c.modId} > Notes/Call History`;

/** Reasons nothing can move on this MOD right now, whatever the step. */
function blockers(b: ModBoard, c: ModCase, s: Standing): Hold[] {
  const out = [...s.review];
  if (s.closed) out.push(hold('closed', 'The carrier already cleared this MOD.'));
  if (!b.links.some(l => JSON.stringify(l) === JSON.stringify(c.link))) out.push(hold('assignmentChanged', 'The policy, writer or assigned agent changed since this MOD was opened.'));
  if (b.held.some(h => h.holds.some(x => x.code === 'insuredConflict') && h.evidence.modId === c.modId && h.evidence.policyNumber === c.link.policyNumber))
    out.push(hold('insuredConflict', 'Another reading ties this MOD to the other insured on the policy.'));
  if (unresolved(c)) out.push(hold('verifyReceipt', 'An earlier attempt may have gone through. Find out before trying again.'));
  if (c.attempts.filter(a => a.step === 'arc' && a.state === 'receipted').length > 1) out.push(hold('possibleDoubleDelivery', 'Two ARC receipts exist for one MOD.'));
  if (amountChanged(c, s)) out.push(hold('amountChangedAfterCod', 'The amount due changed after ARC confirmed the delivery.'));
  if (!currentLetter(c, s)) out.push(hold('noLetter', 'No matching letter for the current revision.'));
  return out;
}

export interface StatusEvidence { applicationId: string; policyNumber: string; status: 'pending' | 'issued' | 'other' | 'unknown'; asOf: number; evidenceRef: string }
/** PROPOSED. A pending check older than this must be repeated. */
export const STATUS_MAX_AGE = 24 * 3_600_000;
/** PROPOSED. An approval is good for one attempt within this time. */
export const APPROVAL_LIFE = 15 * 60_000;

/** ARC delivery is for pending applications only. An open MOD is not proof of that. */
export function codHolds(c: ModCase, cod: CodRequest | null, status: StatusEvidence[], now: number): Hold[] {
  const out: Hold[] = [];
  const mine = status.filter(e => e.applicationId === c.link.applicationId && e.policyNumber === c.link.policyNumber && e.evidenceRef.trim() && e.asOf <= now);
  if (!mine.length) out.push(hold('statusUnverified', 'No verified status for this exact application.'));
  else {
    const asOf = Math.max(...mine.map(e => e.asOf));
    const latest = new Set(mine.filter(e => e.asOf === asOf).map(e => e.status));
    if (latest.size > 1 || (latest.has('pending') && mine.some(e => e.status === 'issued'))) out.push(hold('statusConflict', 'Status readings for this application disagree.'));
    else if (!latest.has('pending')) out.push(hold('notPending', `The application is ${[...latest][0]}, not pending.`));
    else if (now - asOf > STATUS_MAX_AGE) out.push(hold('statusStale', 'The pending status is too old. Check it again.'));
  }
  if (!cod) return [...out, hold('codDetails', 'The delivery details are missing.')];
  const due = standing(c).row.amountDueCents;
  if (due == null || cod.amountDueCents !== due) out.push(hold('changedAmount', 'The amount due is missing or differs from the MOD.'));
  if (!cod.clientAccepted) out.push(hold('clientNotAccepted', 'The client has not accepted the terms.'));
  if (!cod.call.numberCalled.trim() || !Number.isFinite(cod.call.at) || !cod.call.reached.trim() || !cod.call.relationship.trim()) out.push(hold('callDetails', 'The call details are incomplete.'));
  else if (cod.call.at! > now) out.push(hold('callInFuture', 'The client call is dated later than now.'));
  if (cod.recode && !cod.recodeProof) out.push(hold('recodeProof', 'A recode needs authorized personnel or the signed request attached.'));
  if (cod.bankChange && !cod.bankAuthorization) out.push(hold('bankAuthorization', 'Changing to bank draft needs the signed bank authorization.'));
  return out;
}

// ---------- Draft, approve, attempt ----------

export const latestDraft = (c: ModCase, s: Standing, step: Step) => c.drafts.filter(d => d.step === step && d.round === s.round).sort((a, b) => b.version - a.version)[0] ?? null;

/** Everything an approval covers. Any change here means it has to be approved again. */
const fingerprint = (c: ModCase, s: Standing, d: Draft, by: string) =>
  JSON.stringify([c.link, c.modId, s.round, rowContent(s.row), currentLetter(c, s)?.digest ?? null, d, d.step === 'impactNote' ? arcReceipt(c) : null, by]);

/** Save the working copy as a new version. The original letter and earlier versions stay as they were. */
export function saveDraft(b: ModBoard, caseId: string, d: { step: Step; destination: string; body: string; cod?: CodRequest | null; by: string; at: number; baseVersion: number }): Result {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), holds = blockers(b, c, s), last = latestDraft(c, s, d.step);
  if (nextStep(c) !== d.step) holds.push(stepHold(c, s, d.step));
  if (d.by !== c.link.agentId) holds.push(hold('notAssigned', 'Only the assigned agent can edit this response.'));
  if (d.destination !== destinationOf(c, d.step)) holds.push(hold('wrongDestination', `This response goes to ${destinationOf(c, d.step)}.`));
  if ((last?.version ?? 0) !== d.baseVersion) holds.push(hold('draftChanged', 'Someone saved a newer draft. Reload it first.'));
  if (holds.length) return refuse(...holds);
  // Numbers never start over on a new revision, so "version 1" can only ever mean one draft on this MOD.
  const version = Math.max(0, ...c.drafts.filter(x => x.step === d.step).map(x => x.version)) + 1;
  const draft: Draft = { step: d.step, round: s.round, version, destination: d.destination, body: d.body, cod: d.cod ?? null, by: d.by, at: d.at };
  return accept(b, { ...c, drafts: [...c.drafts, draft] });
}
function stepHold(c: ModCase, s: Standing, step: Step): Hold {
  if (step === 'arc' && arcReceipt(c)) return hold('codAlreadyConfirmed', 'ARC already confirmed a delivery for this MOD. A second one needs a person to look at it.');
  if (step === 'impactNote' && s.row.need === 'cod' && !arcReceipt(c)) return hold('needsArcReceipt', 'The Impact note waits for the ARC confirmation.');
  if (step === 'impactNote' && noteDone(c, s)) return hold('alreadySent', 'This note already has a receipt. Waiting for the carrier.');
  const h = rt99Now(c, s);
  if (h && h.election !== 'declined') return hold('rt99Open', 'An RT99 decision is open for this MOD.');
  return hold('needsPerson', 'This MOD has to be finished by an authorized person on the carrier\u2019s side.');
}

/** Checked at approval and again right before the attempt. */
async function stepHolds(b: ModBoard, c: ModCase, step: Step, by: string, status: StatusEvidence[], now: number): Promise<Hold[]> {
  const s = standing(c), holds = blockers(b, c, s), draft = latestDraft(c, s, step), letter = currentLetter(c, s);
  if (nextStep(c) !== step) holds.push(stepHold(c, s, step));
  if (by !== c.link.agentId) holds.push(hold('notAssigned', 'Only the assigned agent can do this.'));
  if (letter && !(await letterIntact(letter))) holds.push(hold('originalChanged', 'The original no longer matches its digest.'));
  if (!draft || !draft.body.trim()) holds.push(hold('noDraft', 'Nothing has been written yet.'));
  else if (step === 'arc') holds.push(...codHolds(c, draft.cod, status, now));
  else { const arc = arcReceipt(c); if (arc && !names(draft.body, arc.confirmationId)) holds.push(hold('missingConfirmation', 'The note does not mention the ARC confirmation.')); }
  return holds;
}

/** One confirmation number, however it was typed or pasted: no spaces, invisible characters, punctuation or case. */
const sameId = (s: string) => plain(s).replace(/[^\p{L}\p{N}]/gu, '');
const plain = (s: string) => s.normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase().trim();
/** Does the text name this exact number, not a longer one that contains it? */
const names = (text: string, id: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?<![\\p{L}\\p{N}][-_./])${plain(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|[-_][\\p{L}\\p{N}]|[./]\\p{N})`, 'u').test(plain(text));

/** The assigned agent approves one exact version for one attempt. `version` is the one they were looking at. */
export async function approve(b: ModBoard, caseId: string, a: { step: Step; version: number; by: string; at: number; status?: StatusEvidence[] }): Promise<Result> {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), draft = latestDraft(c, s, a.step), holds = await stepHolds(b, c, a.step, a.by, a.status ?? [], a.at);
  if (draft && draft.version !== a.version) holds.push(hold('draftChanged', 'The draft changed after it was opened for approval.'));
  if (holds.length) return refuse(...holds);
  const approval: Approval = { id: `approval-${c.approvals.length + 1}`, caseId: c.id, round: s.round, version: draft!.version, step: a.step, fingerprint: fingerprint(c, s, draft!, a.by), by: a.by, at: a.at, expiresAt: a.at + APPROVAL_LIFE, usedBy: null };
  // One live approval per step: a new one replaces any that were never used.
  const earlier = c.approvals.map(x => (x.step === a.step && !x.usedBy ? { ...x, usedBy: 'replaced' } : x));
  return accept(b, { ...c, approvals: [...earlier, approval] });
}
function liveApproval(c: ModCase, s: Standing, step: Step, now: number): Approval | null {
  const d = latestDraft(c, s, step);
  return (d && c.approvals.find(a => a.caseId === c.id && a.round === s.round && a.version === d.version && a.step === step && !a.usedBy && now >= a.at && now < a.expiresAt && a.fingerprint === fingerprint(c, s, d, a.by))) || null;
}

/**
 * Record the attempt BEFORE the agent submits, and commit it (see createJournal) before going on. If anything is
 * interrupted after this point the attempt stays open and must be reconciled, so a second submission can't happen quietly.
 */
export async function beginAttempt(b: ModBoard, caseId: string, a: { step: Step; approvalId: string; by: string; at: number; status?: StatusEvidence[] }): Promise<Result> {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), holds = await stepHolds(b, c, a.step, a.by, a.status ?? [], a.at);
  const approval = liveApproval(c, s, a.step, a.at);
  if (!approval || approval.id !== a.approvalId || approval.by !== a.by) holds.push(hold('noApproval', 'The approval is missing, used, expired or for an earlier version.'));
  if (holds.length) return refuse(...holds);
  const id = `attempt-${c.attempts.length + 1}`;
  const attempt: Attempt = { id, step: a.step, round: s.round, approvalId: a.approvalId, by: a.by, startedAt: a.at, state: 'started',
    amountDueCents: a.step === 'arc' ? latestDraft(c, s, 'arc')!.cod!.amountDueCents : null, receipt: null, finding: null };
  return accept(b, { ...c, attempts: [...c.attempts, attempt], approvals: c.approvals.map(x => (x.id === a.approvalId ? { ...x, usedBy: id } : x)) });
}

const setAttempt = (b: ModBoard, c: ModCase, a: Attempt): Result => accept(b, { ...c, attempts: c.attempts.map(x => (x.id === a.id ? a : x)) });
const NO_ATTEMPT = hold('noAttempt', 'That attempt is not on this MOD.');

/** Timeout, sign-out or restart: it may or may not have gone through. */
export function recordTimeout(b: ModBoard, caseId: string, attemptId: string): Result {
  const c = findCase(b, caseId), a = c?.attempts.find(x => x.id === attemptId);
  if (!c || !a) return refuse(NO_ATTEMPT);
  return a.state === 'started' ? setAttempt(b, c, { ...a, state: 'unknown' }) : { ok: true, board: b };
}

/** Accept a receipt only for the exact attempt it belongs to. A receipt confirms delivery, never clearance. */
export function recordReceipt(b: ModBoard, caseId: string, attemptId: string, r: Receipt): Result {
  const c = findCase(b, caseId), a = c?.attempts.find(x => x.id === attemptId);
  if (!c || !a) return refuse(NO_ATTEMPT);
  const holds: Hold[] = [];
  if (!sameId(r.confirmationId)) holds.push(hold('missingIdentifier', 'The receipt has no confirmation number.'));
  if (r.channel !== (a.step === 'arc' ? 'arc' : 'impact') || r.policyNumber !== c.link.policyNumber || !sameName(r.insured, c.link.insured)
    || (r.modId ? r.modId !== c.modId : a.step === 'impactNote') || r.at < a.startedAt
    || (a.step === 'arc' && (r.choice !== 'C.O.D. Only' || r.amountDueCents !== a.amountDueCents)))
    holds.push(hold('receiptMismatch', 'The receipt is not for this exact submission.'));
  const others = b.cases.flatMap(x => x.attempts.map(t => ({ x, t }))).filter(({ x, t }) => !(x.id === c.id && t.id === a.id) && t.step === a.step);
  if (others.some(({ t }) => t.receipt && sameId(t.receipt.confirmationId) === sameId(r.confirmationId))) holds.push(hold('receiptUsed', 'That confirmation already belongs to another submission.'));
  // ARC may not print the MOD. If another open attempt fits equally well, a person has to say which one it is.
  if (others.some(({ x, t }) => (t.state === 'started' || t.state === 'unknown') && (x.id === c.id || !r.modId) && x.link.policyNumber === r.policyNumber && sameName(x.link.insured, r.insured) && t.amountDueCents === r.amountDueCents))
    holds.push(hold('ambiguousReceipt', 'The receipt fits more than one open submission.'));
  if (a.receipt && sameId(a.receipt.confirmationId) !== sameId(r.confirmationId)) holds.push(hold('secondReceipt', 'This submission already has a different confirmation.'));
  if (holds.length) return refuse(...holds);
  return a.receipt ? { ok: true, board: b } : setAttempt(b, c, { ...a, state: 'receipted', receipt: { ...r, confirmationId: plain(r.confirmationId) } });
}

export type Finding = { kind: 'delivered'; receipt: Receipt } | { kind: 'notDelivered'; by: string; at: number; evidenceRef: string } | { kind: 'unclear' };
/** Find out what really happened. Only proof that it was NOT delivered lets the agent approve and try again. */
export function reconcile(b: ModBoard, caseId: string, attemptId: string, f: Finding): Result {
  if (f.kind === 'delivered') return recordReceipt(b, caseId, attemptId, f.receipt);
  const c = findCase(b, caseId), a = c?.attempts.find(x => x.id === attemptId);
  if (!c || !a) return refuse(NO_ATTEMPT);
  if (f.kind === 'unclear') return recordTimeout(b, caseId, attemptId);
  if (a.state === 'receipted') return refuse(hold('alreadyConfirmed', 'This submission already has a receipt.'));
  if (!f.by.trim() || !f.evidenceRef.trim()) return refuse(hold('missingEvidence', 'Say who checked and what showed it was not delivered.'));
  if (!(f.at >= a.startedAt)) return refuse(hold('evidenceTooEarly', 'That check was made before this attempt, so it proves nothing about it.'));
  return setAttempt(b, c, { ...a, state: 'notDelivered', finding: { by: f.by, at: f.at, evidenceRef: f.evidenceRef } });
}

/**
 * The amount due changed after ARC confirmed. Only for when the carrier says the first delivery still stands: who asked, when
 * and what shows it. If more money is due, leave it in review. A second delivery needs a person.
 */
export function resolveAmountChange(b: ModBoard, caseId: string, r: { by: string; at: number; evidenceRef: string }): Result {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), arc = arcReceipt(c);
  if (!arc || !amountChanged(c, s)) return refuse(hold('nothingChanged', 'There is no changed amount to settle.'));
  if (s.review.length) return refuse(...s.review);
  if (r.by !== c.link.agentId) return refuse(hold('notAssigned', 'Only the assigned agent can do this.'));
  if (!r.evidenceRef.trim()) return refuse(hold('missingEvidence', 'Say what shows the first delivery still stands.'));
  if (!(r.at >= Math.max(arc.at, s.row.seenAt))) return refuse(hold('evidenceTooEarly', 'That check was made before the amount changed.'));
  return accept(b, { ...c, amountChecks: [...c.amountChecks, { ...r, round: s.round, confirmationId: arc.confirmationId, amountDueCents: s.row.amountDueCents }] });
}

/** After an ARC receipt: suggested wording for the separate Impact note. Not saved, not approved, not sent. */
export function suggestNote(c: ModCase): { step: 'impactNote'; destination: string; body: string } | null {
  const r = arcReceipt(c);
  if (!r || nextStep(c) !== 'impactNote' || amountChanged(c, standing(c))) return null;
  return { step: 'impactNote', destination: destinationOf(c, 'impactNote'), body: `C.O.D. delivery submitted through ARC. Confirmation ${r.confirmationId}. Amount due ${dollars(r.amountDueCents)}. Please confirm this requirement.` };
}
const dollars = (cents: number | null) => (cents == null ? 'not given' : `$${(cents / 100).toFixed(2)}`);

// ---------- RT99 and other steps a person finishes ----------

const RT99_FIELDS: [keyof Rt99Figures, string][] = [['originalPremiumCents', 'original premium'], ['offeredPremiumCents', 'offered premium'], ['originalFaceCents', 'original face amount'],
  ['reducedFaceCents', 'reduced face amount'], ['optionalCoverage', 'optional coverage'], ['completeBy', 'deadline'], ['returnInstructions', 'return instructions']];

/** Lay the offer next to the printed letter for a person. Dispatch never picks, fills in, signs or returns the form. */
export function prepareRt99(b: ModBoard, caseId: string, p: { offer: Rt99Figures; letter: Rt99Figures; notes: string; by: string; at: number }): Result {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), holds = blockers(b, c, s);
  if (!s.row.rt99Offered && s.row.need !== 'rt99') holds.push(hold('rt99NotOffered', 'The carrier did not offer an RT99 on this MOD.'));
  if (arcReceipt(c)) holds.push(hold('codAlreadyConfirmed', 'The original terms were already delivered through ARC.'));
  if (p.by !== c.link.agentId) holds.push(hold('notAssigned', 'Only the assigned agent can prepare this.'));
  if (holds.length) return refuse(...holds);
  const empty = (v: string | number | null) => v == null || v === '';
  const missing = RT99_FIELDS.filter(([k]) => empty(p.offer[k]) || empty(p.letter[k])).map(([, n]) => n);
  const differs = RT99_FIELDS.filter(([k]) => !empty(p.offer[k]) && !empty(p.letter[k]) && p.offer[k] !== p.letter[k]).map(([, n]) => n);
  const h: Rt99Handoff = { round: s.round, offer: p.offer, letter: p.letter, missing, differs, notes: p.notes, preparedBy: p.by, at: p.at, election: 'undecided', signature: 'notCollected' };
  return accept(b, { ...c, rt99: [...c.rt99.filter(x => x.round !== s.round), h] });
}

/** Write down what the client decided, or where the signed form is. It stays on the queue through signature review. */
export function updateRt99(b: ModBoard, caseId: string, u: { election?: 'rt99' | 'declined'; signature?: Rt99Handoff['signature'] }): Result {
  const c = findCase(b, caseId), s = c && standing(c), h = c && s && rt99Now(c, s);
  if (!c || !h) return refuse(hold('noRt99', 'No RT99 is prepared for the current requirement.'));
  const next = { ...h, ...u };
  if (next.election === 'rt99' && (h.missing.length || h.differs.length)) return refuse(hold('rt99Figures', `Check first: ${[...h.missing, ...h.differs].join(', ')}.`));
  if (next.signature !== 'notCollected' && next.election !== 'rt99') return refuse(hold('noElection', 'The client has not chosen the RT99.'));
  return accept(b, { ...c, rt99: c.rt99.map(x => (x === h ? next : x)) });
}

/** A person says they finished it on the carrier's side. That means waiting, not cleared. */
export function recordHandled(b: ModBoard, caseId: string, h: Omit<Handled, 'round'>): Result {
  const c = findCase(b, caseId);
  if (!c) return refuse(NO_CASE);
  const s = standing(c), holds = blockers(b, c, s), rt = rt99Now(c, s), need = s.row.need;
  if (!h.by.trim() || !h.evidenceRef.trim()) holds.push(hold('missingEvidence', 'Say who finished it and what shows it.'));
  // An RT99 never stands in for a signed amendment, and COD alone goes through the ARC step above.
  if (h.document === 'rt99' ? !(need === 'rt99' || need === 'cod') : h.document !== need) holds.push(hold('wrongDocument', 'That document does not answer this requirement.'));
  if (h.document === 'rt99' && !(rt?.election === 'rt99' && rt.signature === 'reviewed')) holds.push(hold('rt99Open', 'The RT99 still needs the client\u2019s choice and a signature review.'));
  if (holds.length) return refuse(...holds);
  return accept(b, { ...c, handled: [...c.handled, { ...h, round: s.round }] });
}

// ---------- The Production queue ----------

export type Stage = 'review' | 'needsAction' | 'draft' | 'approved' | 'verifyReceipt' | 'person' | 'waiting' | 'cleared';
export interface ModEntry {
  caseId: string; modId: string; policyNumber: string; insured: string; stage: Stage; next: string; completeBy: string | null;
  exposure: ModRow['exposure']; review: Hold[]; missingSince: number | null;
}

export function modEntry(b: ModBoard, c: ModCase, now: number): ModEntry {
  const s = standing(c), step = nextStep(c), rt = rt99Now(c, s), review = [...s.review];
  if (s.closed && unresolved(c)) review.push(hold('clearedWithOpenAttempt', 'Cleared, but one submission was never confirmed.'));
  if (!s.closed) review.push(...blockers(b, c, s).filter(h => ['assignmentChanged', 'insuredConflict', 'possibleDoubleDelivery', 'amountChangedAfterCod'].includes(h.code)));
  const at = (stage: Stage, next: string): ModEntry => ({ caseId: c.id, modId: c.modId, policyNumber: c.link.policyNumber, insured: c.link.insured, stage, next,
    completeBy: s.row.completeBy, exposure: s.row.exposure, review, missingSince: stillMissing(c.missingSince, Math.max(...c.rows.map(r => r.seenAt))) });
  if (s.closed) return at('cleared', review.length ? 'Check the newer information' : 'Nothing to do');
  if (unresolved(c)) return at('verifyReceipt', 'Find out if the last submission went through. Do not send it again.');
  if (review.length) return at('review', review[0].detail);
  if (noteDone(c, s) || handledNow(c, s)) return at('waiting', 'Waiting for the carrier to confirm');
  if (rt?.election === 'undecided') return at('person', 'Go over the RT99 with the client');
  if (rt?.election === 'rt99') return at('person', rt.signature === 'reviewed' ? 'Return the signed RT99 on the carrier\u2019s side' : 'Finish the RT99 signature review');
  if (!step) return at('person', s.row.need === 'rt99' ? 'Prepare the RT99 comparison' : s.row.need === 'unknown' ? 'Read the letter and find out what is needed' : 'Finish the signed documents on the carrier\u2019s side');
  if (liveApproval(c, s, step, now)) return at('approved', step === 'arc' ? 'Submit the C.O.D. in ARC' : 'Post the note in Impact');
  if (latestDraft(c, s, step)) return at('draft', 'Review and approve the draft');
  return at('needsAction', !currentLetter(c, s) ? 'Attach the letter for this revision' : step === 'arc' ? 'Prepare the C.O.D. delivery' : 'Write the Impact note');
}

export interface ModQueue {
  /** What the agent has to do, by Complete By and then the larger amount at risk. */
  actions: ModEntry[];
  /** Also to do, but with no Complete By date. Shown on their own so they aren't buried. */
  undated: ModEntry[];
  /** The agent's part is done. Not counted, but `dueWarning` stays on while the deadline is near or past. */
  waiting: (ModEntry & { dueWarning: boolean })[];
  /** Cleared MODs with something odd, and evidence that couldn't be placed. Not counted as actions. */
  check: ModEntry[]; held: HeldEvidence[];
  counts: { actions: number; policies: number; checks: number }; exposureCents: number;
}

/** `warnBy` is a calendar day (YYYY-MM-DD) like Complete By, so daylight saving can't move a deadline. */
export function modQueue(b: ModBoard, now: number, warnBy: string): ModQueue {
  const all = b.cases.map(c => modEntry(b, c, now));
  const todo = all.filter(e => e.stage !== 'cleared' && e.stage !== 'waiting');
  const byDue = (x: ModEntry, y: ModEntry) => (x.completeBy ?? '').localeCompare(y.completeBy ?? '') || (y.exposure?.cents ?? 0) - (x.exposure?.cents ?? 0) || order(x.caseId, y.caseId);
  // Two MODs on one policy put the same premium at risk once, not twice.
  const risk = new Map<string, number>();
  for (const e of todo) if (e.exposure) { const k = JSON.stringify([e.policyNumber, e.exposure.period]); risk.set(k, Math.max(risk.get(k) ?? 0, e.exposure.cents)); }
  const check = all.filter(e => e.stage === 'cleared' && e.review.length);
  return {
    actions: todo.filter(e => e.completeBy).sort(byDue), undated: todo.filter(e => !e.completeBy).sort(byDue),
    waiting: all.filter(e => e.stage === 'waiting').sort(byDue).map(e => ({ ...e, dueWarning: !!e.completeBy && e.completeBy <= warnBy })),
    check, held: b.held,
    counts: { actions: todo.length, policies: new Set(todo.map(e => e.policyNumber)).size, checks: check.length + b.held.length },
    exposureCents: [...risk.values()].reduce((t, n) => t + n, 0),
  };
}

/** All Today gets: a count and a link to the same queue. Never a task of its own. */
export const todayLink = (q: ModQueue) => ({ page: 'production' as const, filter: 'mods' as const, ...q.counts });

// ---------- Two workers, or a restart ----------

/** In-memory stand-in for a stored board with a version check. A save based on an old copy is refused. */
export function createJournal(start: ModBoard) {
  let version = 1, saved = JSON.stringify(start);
  return {
    read: () => ({ version, board: JSON.parse(saved) as ModBoard }),
    commit(baseVersion: number, board: ModBoard) {
      if (baseVersion !== version) return false;
      saved = JSON.stringify(board); version++;
      return true;
    },
  };
}
