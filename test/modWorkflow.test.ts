// MOD letters and delivery (T-030). Every person, policy, amount, letter and receipt here is made up.
import { describe, expect, it } from 'vitest';
import {
  APPROVAL_LIFE, STATUS_MAX_AGE, approve, attachLetter, beginAttempt, codHolds, createJournal, destinationOf, emptyBoard, letterIntact, modEntry, modQueue,
  prepareRt99, receive, reconcile, recordHandled, recordMissing, recordReceipt, recordTimeout, saveDraft, sealLetter, standing, suggestNote, todayLink, updateRt99,
  type CarrierOutcome, type CodRequest, type LetterFields, type ModBoard, type ModRow, type PolicyLink, type Receipt, type Result, type Rt99Figures, type StatusEvidence, type Step,
} from '../src/production/modWorkflow';

const H = 3_600_000, DAY = 24 * H;
const T = Date.UTC(2027, 0, 10, 15);
const WARN = '2027-01-12';
const link: PolicyLink = {
  fictional: true, accountId: 'acct-1', carrier: 'Sample Life', agentId: 'me', writerId: 'W-100', clientId: 'client-1',
  insuredId: 'ins-1', insured: 'Test Person', applicationId: 'APP-1', policyNumber: '0012345',
};
const row = (over: Partial<ModRow> = {}): ModRow => ({
  fictional: true, type: 'row', accountId: 'acct-1', writerId: 'W-100', policyNumber: '0012345', insured: 'Test Person', modId: 'M1',
  revision: 1, issuedAt: T - 4 * DAY, seenAt: T - DAY, status: 'Assigned', need: 'note', rt99Offered: false, amountDueCents: null,
  completeBy: '2027-01-12', summary: 'Made-up question', exposure: null, ...over,
});
const outcome = (over: Partial<CarrierOutcome> = {}): CarrierOutcome => ({
  fictional: true, type: 'outcome', kind: 'cleared', accountId: 'acct-1', writerId: 'W-100', policyNumber: '0012345', insured: 'Test Person',
  modId: 'M1', revision: 1, effectiveAt: T, evidenceRef: 'history-1', seenAt: T, ...over,
});
const codRow = (over: Partial<ModRow> = {}) => row({ need: 'cod', amountDueCents: 8450, ...over });
const fields = (r: ModRow, over: Partial<LetterFields> = {}): LetterFields => ({
  carrier: 'Sample Life', writerId: r.writerId, policyNumber: r.policyNumber, insured: r.insured, modId: r.modId, revision: r.revision, need: r.need,
  amountDueCents: r.amountDueCents, completeBy: r.completeBy, pages: 2, blankPages: 0, duplicateFields: [], ...over,
});
const letter = (r: ModRow, over: Partial<LetterFields> = {}, text = 'fictional letter') =>
  sealLetter({ fictional: true, bytes: new TextEncoder().encode(text), receivedAt: T, by: 'me', fields: fields(r, over) });
const boardOf = (evidence: (ModRow | CarrierOutcome)[], links = [link]) => evidence.reduce(receive, emptyBoard('me', links));
const must = (r: Result): ModBoard => { if (!r.ok) throw new Error(r.holds.map(h => h.code).join(', ')); return r.board; };
const codes = (r: Result) => (r.ok ? [] : r.holds.map(h => h.code));
const caseOf = (b: ModBoard, modId = 'M1') => b.cases.find(c => c.modId === modId)!;
const idOf = (b: ModBoard, modId = 'M1') => caseOf(b, modId).id;
const stage = (b: ModBoard, modId = 'M1', now = T) => modEntry(b, caseOf(b, modId), now).stage;
const open = (b: ModBoard) => { const q = modQueue(b, T, WARN); return [...q.actions, ...q.undated].map(e => e.modId); };
function permutations<X>(xs: X[]): X[][] { return xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(p => [x, ...p])); }

const pending = (over: Partial<StatusEvidence> = {}): StatusEvidence => ({ applicationId: 'APP-1', policyNumber: '0012345', status: 'pending', asOf: T - H, evidenceRef: 'aws-1', ...over });
const cod = (over: Partial<CodRequest> = {}): CodRequest => ({
  amountDueCents: 8450, clientAccepted: true, call: { numberCalled: '555-0100', at: T - 2 * H, reached: 'Test Person', relationship: 'Self' },
  recode: false, recodeProof: null, bankChange: false, bankAuthorization: false, ...over,
});
const arcReceiptFor = (over: Partial<Receipt> = {}): Receipt => ({ channel: 'arc', confirmationId: 'ARC-777', policyNumber: '0012345', insured: 'Test Person', modId: null, choice: 'C.O.D. Only', amountDueCents: 8450, at: T + 60_000, ...over });
const noteReceiptFor = (over: Partial<Receipt> = {}): Receipt => ({ channel: 'impact', confirmationId: 'NOTE-1', policyNumber: '0012345', insured: 'Test Person', modId: 'M1', choice: null, amountDueCents: null, at: T + 10 * 60_000, ...over });

const ready = async (r: ModRow) => { const b = boardOf([r]); return must(await attachLetter(b, idOf(b, r.modId!), await letter(r))); };
const draft = (b: ModBoard, step: Step, body: string, baseVersion = 0, modId = 'M1') =>
  saveDraft(b, idOf(b, modId), { step, destination: destinationOf(caseOf(b, modId), step), body, cod: step === 'arc' ? cod() : null, by: 'me', at: T, baseVersion });
const ok = (b: ModBoard, step: Step, version = 1, at = T, status = [pending()]) => approve(b, idOf(b), { step, version, by: 'me', at, status });
const begin = (b: ModBoard, step: Step, at = T, status = [pending()]) =>
  beginAttempt(b, idOf(b), { step, approvalId: caseOf(b).approvals.at(-1)?.id ?? 'none', by: 'me', at, status });
/** A COD MOD with one ARC attempt already recorded. */
async function arcStarted() {
  const b = must(await ok(must(draft(await ready(codRow()), 'arc', 'C.O.D. delivery')), 'arc'));
  return must(await begin(b, 'arc'));
}

describe('what opens and closes a MOD', () => {
  const m2 = row({ modId: 'M2', issuedAt: T - DAY, completeBy: '2027-01-14', summary: 'Second made-up question' });
  it('clearing M1 and replaying its older row leaves only M2, in all 24 orders', () => {
    const evidence = [row(), row({ seenAt: T + DAY }), outcome(), m2];
    for (const p of permutations(evidence)) {
      const b = boardOf(p);
      expect(open(b)).toEqual(['M2']);
      expect(b.held).toEqual([]);
      expect(modQueue(b, T, WARN).counts).toEqual({ actions: 1, policies: 1, checks: 0 });
    }
  });
  it('still listed, missing, back again, or a carrier label of Completed changes nothing', () => {
    let b = boardOf([row(), row({ seenAt: T, status: 'Completed' })]);
    b = recordMissing(b, idOf(b), T + H);
    expect(open(b)).toEqual(['M1']);
    b = receive(b, row({ seenAt: T + 2 * H, status: 'Submitted' }));
    expect(open(b)).toEqual(['M1']);
    b = recordMissing(receive(b, outcome()), idOf(b), T + 3 * H);
    b = receive(b, row({ seenAt: T + 9 * DAY, status: 'Assigned' }));
    expect(open(b)).toEqual([]);
    expect(stage(b)).toBe('cleared');
  });
  it('an explicit later denial or correction reopens only that MOD, once', () => {
    for (const again of [outcome({ kind: 'denied', effectiveAt: T + DAY }), outcome({ kind: 'correction', revision: 2, effectiveAt: T + DAY })]) {
      const rows = again.revision === 2 ? [row(), row({ revision: 2, issuedAt: T + DAY })] : [row()];
      for (const p of permutations([...rows, outcome(), again, { ...again, seenAt: T + 5 * DAY }])) {
        const b = boardOf([m2, outcome({ modId: 'M2' }), ...p]);
        expect(open(b)).toEqual(['M1']);
        expect(standing(caseOf(b)).review).toEqual([]);
      }
    }
  });
  it('an older clearance replayed after a correction does not close it', () => {
    const b = boardOf([row(), outcome(), row({ revision: 2 }), outcome({ kind: 'correction', revision: 2, effectiveAt: T + DAY }), outcome({ seenAt: T + 9 * DAY })]);
    expect(open(b)).toEqual(['M1']);
  });
  it.each([
    ['no revision', { revision: null }], ['no date', { effectiveAt: null }], ['no proof', { evidenceRef: ' ' }],
  ])('a clearance with %s is not used and is flagged', (_n, over) => {
    const b = boardOf([row(), outcome(over)]);
    expect(stage(b)).toBe('review');
    expect(standing(caseOf(b)).review.map(h => h.code)).toEqual(['incompleteOutcome']);
  });
  it('opposite decisions at the same moment: neither is used', () => {
    for (const p of permutations([row(), outcome(), outcome({ kind: 'denied', evidenceRef: 'history-2' })])) {
      expect(standing(caseOf(boardOf(p)))).toMatchObject({ closed: false, review: [{ code: 'conflictingOutcomes' }] });
    }
  });
  it('a newer row after clearance stays closed but is shown to check', () => {
    const b = boardOf([row(), outcome(), row({ revision: 2, issuedAt: T + DAY })]);
    const q = modQueue(b, T, WARN);
    expect(q.counts).toEqual({ actions: 0, policies: 0, checks: 1 });
    expect(q.check[0].review.map(h => h.code)).toEqual(['newerRowAfterClearance']);
  });
  it('a clearance for a revision that was already replaced does not close the newer one', () => {
    const b = boardOf([row(), row({ revision: 2, issuedAt: T - H }), outcome()]);
    expect(stage(b)).toBe('review');
    expect(standing(caseOf(b)).review.map(h => h.code)).toEqual(['clearanceForOlderRevision']);
  });
  it('conflicting copies and a missing revision are held, showing the earliest deadline', () => {
    for (const p of permutations([row(), row({ completeBy: '2027-01-11' })])) {
      const s = standing(caseOf(boardOf(p)));
      expect(s.review.map(h => h.code)).toEqual(['conflictingRows']);
      expect(s.row.completeBy).toBe('2027-01-11');
    }
    expect(standing(caseOf(boardOf([row({ revision: null })]))).review.map(h => h.code)).toEqual(['missingRevision']);
  });
});

describe('matching the exact insured, policy, MOD and letter revision', () => {
  const spouse: PolicyLink = { ...link, insuredId: 'ins-2', insured: 'Sample Spouse', applicationId: 'APP-2' };
  it.each([
    ['a dropped leading zero', { policyNumber: '12345' }, 'noVerifiedPolicy'], ['another writer', { writerId: 'W-9' }, 'noVerifiedPolicy'],
    ['another insured', { insured: 'Someone Else' }, 'wrongInsured'], ['no MOD id', { modId: null }, 'missingIdentifier'], ['no policy', { policyNumber: null }, 'missingIdentifier'],
  ])('holds a row with %s', (_n, over, code) => {
    const b = boardOf([row(over)]);
    expect(b.cases).toEqual([]);
    expect(b.held[0].holds.map(h => h.code)).toEqual([code]);
    expect(modQueue(b, T, WARN).counts.checks).toBe(1);
  });
  it('leaves out another agent\u2019s MOD entirely', () => {
    expect(boardOf([row()], [{ ...link, agentId: 'other' }])).toMatchObject({ cases: [], held: [] });
  });
  it('keeps two insureds on one policy apart, and blocks a MOD tied to both in either order', () => {
    const two = boardOf([row(), row({ modId: 'M2', insured: 'Sample Spouse' })], [link, spouse]);
    expect(two.cases.map(c => c.link.insuredId)).toEqual(['ins-1', 'ins-2']);
    for (const p of permutations([row(), row({ insured: 'Sample Spouse' })])) {
      const b = boardOf(p, [link, spouse]);
      expect(b.cases).toHaveLength(1);
      expect(stage(b)).toBe('review');
    }
    expect(boardOf([row()], [link, { ...spouse, insured: 'test  person' }]).held[0].holds[0].code).toBe('ambiguousInsured');
  });
  it.each<[string, Partial<LetterFields>, string]>([
    ['insured', { insured: 'Someone Else' }, 'wrongInsured'], ['policy', { policyNumber: '12345' }, 'wrongPolicy'], ['MOD', { modId: 'M2' }, 'wrongMod'],
    ['revision', { revision: 2 }, 'wrongRevision'], ['writer', { writerId: 'W-9' }, 'wrongWriter'], ['carrier', { carrier: 'Other Life' }, 'wrongCarrier'],
    ['amount', { amountDueCents: 9999 }, 'changedAmount'], ['deadline', { completeBy: '2027-02-01' }, 'changedDeadline'], ['request', { need: 'amendment' }, 'changedNeed'],
    ['missing id', { modId: null }, 'missingIdentifier'], ['duplicate field', { duplicateFields: ['policy number'] }, 'duplicateField'], ['blank page', { blankPages: 1 }, 'blankPage'],
  ])('rejects a letter with the wrong %s', async (_n, over, code) => {
    const b = boardOf([codRow()]);
    expect(codes(await attachLetter(b, idOf(b), await letter(codRow(), over)))).toEqual([code]);
  });
  it('a letter for the old revision stops counting when the MOD is revised, and a second original is refused', async () => {
    let b = await ready(row());
    expect(codes(await attachLetter(b, idOf(b), await letter(row(), {}, 'different file')))).toEqual(['secondOriginal']);
    b = receive(must(draft(b, 'impactNote', 'Answer')), row({ revision: 2, issuedAt: T }));
    expect(stage(b)).toBe('needsAction');
    expect(codes(draft(b, 'impactNote', 'Answer'))).toEqual(['noLetter']);
    expect(caseOf(b).letters).toHaveLength(1);
    expect(caseOf(b).drafts).toHaveLength(1);
  });
});

describe('original and drafts', () => {
  it('the original cannot be edited, and a swapped one is caught', async () => {
    const l = await letter(row());
    expect(() => { (l as { digest: string }).digest = 'x'; }).toThrow(TypeError);
    expect(() => { l.fields.duplicateFields.push('x'); }).toThrow(TypeError);
    expect(await letterIntact(l)).toBe(true);
    let b = must(draft(await ready(row()), 'impactNote', 'Answer'));
    const c = caseOf(b);
    b = { ...b, cases: [{ ...c, letters: [{ ...c.letters[0], contentBase64: btoa('edited') }] }] };
    expect(codes(await ok(b, 'impactNote'))).toContain('originalChanged');
  });
  it('edits add versions, keep the original, and refuse a save over someone else\u2019s', async () => {
    const b0 = await ready(row());
    const b1 = must(draft(b0, 'impactNote', 'First'));
    const b2 = must(draft(b1, 'impactNote', 'Second', 1));
    expect(codes(draft(b2, 'impactNote', 'Late edit', 1))).toEqual(['draftChanged']);
    expect(caseOf(b2).drafts.map(d => d.body)).toEqual(['First', 'Second']);
    expect(caseOf(b2).letters).toEqual(caseOf(b0).letters);
  });
  it('any edit after approval needs a new approval', async () => {
    const b = must(await ok(must(draft(await ready(row()), 'impactNote', 'First')), 'impactNote'));
    expect(stage(b)).toBe('approved');
    const edited = must(draft(b, 'impactNote', 'Second', 1));
    expect(stage(edited)).toBe('draft');
    expect(codes(await begin(edited, 'impactNote'))).toEqual(['noApproval']);
    expect(codes(await ok(edited, 'impactNote', 1))).toEqual(['draftChanged']);
  });
  it('rejects the wrong destination, the wrong person, an expired approval and a changed assignment', async () => {
    const b = await ready(row());
    expect(codes(saveDraft(b, idOf(b), { step: 'impactNote', destination: 'AWS > General Notes', body: 'x', by: 'me', at: T, baseVersion: 0 }))).toEqual(['wrongDestination']);
    const d = must(draft(b, 'impactNote', 'Answer'));
    expect(codes(await approve(d, idOf(d), { step: 'impactNote', version: 1, by: 'other', at: T }))).toEqual(['notAssigned']);
    const a = must(await ok(d, 'impactNote'));
    expect(codes(await begin(a, 'impactNote', T + APPROVAL_LIFE))).toEqual(['noApproval']);
    expect(codes(await begin({ ...a, links: [{ ...link, agentId: 'other' }] }, 'impactNote'))).toContain('assignmentChanged');
  });
});

describe('C.O.D. only on a verified pending application', () => {
  it.each<[string, StatusEvidence[], string]>([
    ['no status (an open MOD is not proof)', [], 'statusUnverified'], ['issued', [pending({ status: 'issued' })], 'notPending'], ['unknown', [pending({ status: 'unknown' })], 'notPending'],
    ['another application', [pending({ applicationId: 'APP-9' })], 'statusUnverified'], ['another policy', [pending({ policyNumber: '12345' })], 'statusUnverified'],
    ['no proof', [pending({ evidenceRef: '' })], 'statusUnverified'], ['a future date', [pending({ asOf: T + H })], 'statusUnverified'],
    ['an old check', [pending({ asOf: T - STATUS_MAX_AGE - 1 })], 'statusStale'], ['disagreeing checks', [pending(), pending({ status: 'issued', asOf: T - 5 * H })], 'statusConflict'],
  ])('blocks approval with %s', async (_n, status, code) => {
    const b = must(draft(await ready(codRow()), 'arc', 'C.O.D. delivery'));
    expect(codes(await ok(b, 'arc', 1, T, status))).toEqual([code]);
  });
  it('checks again right before the attempt', async () => {
    const b = must(await ok(must(draft(await ready(codRow()), 'arc', 'C.O.D. delivery')), 'arc'));
    expect(codes(await begin(b, 'arc', T + 60_000, [pending(), pending({ status: 'issued', asOf: T })]))).toEqual(['notPending']);
  });
  it.each<[string, Partial<CodRequest>, string]>([
    ['a changed amount', { amountDueCents: 8400 }, 'changedAmount'], ['no client acceptance', { clientAccepted: false }, 'clientNotAccepted'],
    ['a recode without proof', { recode: true }, 'recodeProof'], ['a bank change without authorization', { bankChange: true }, 'bankAuthorization'],
    ['an incomplete call', { call: { numberCalled: '', at: null, reached: '', relationship: '' } }, 'callDetails'],
  ])('blocks %s', (_n, over, code) => {
    expect(codHolds(caseOf(boardOf([codRow()])), cod(over), [pending()], T).map(h => h.code)).toEqual([code]);
  });
  it('accepts either recode proof', () => {
    const c = caseOf(boardOf([codRow()]));
    for (const recodeProof of ['authorizedPersonnel', 'signedRequest'] as const) expect(codHolds(c, cod({ recode: true, recodeProof }), [pending()], T)).toEqual([]);
  });
  it.each(['amendment', 'codAndAmendment', 'unknown'] as const)('leaves %s to a person', async need => {
    const b = await ready(row({ need }));
    expect(stage(b)).toBe('person');
    expect(codes(draft(b, 'arc', 'x'))).toEqual(['needsPerson']);
  });
});

describe('timeout, reconcile, receipt, note, clearance', () => {
  it('runs the whole path, with one ARC submission even though the reply was lost', async () => {
    const filed: Receipt[] = []; // the pretend carrier
    let b = await arcStarted();
    filed.push(arcReceiptFor());
    b = must(recordTimeout(b, idOf(b), 'attempt-1'));
    expect(stage(b)).toBe('verifyReceipt');
    expect(codes(await ok(b, 'arc'))).toContain('verifyReceipt');
    expect(codes(await begin(b, 'arc'))).toContain('verifyReceipt');
    b = must(reconcile(b, idOf(b), 'attempt-1', { kind: 'unclear' }));
    expect(stage(b)).toBe('verifyReceipt');
    b = must(reconcile(b, idOf(b), 'attempt-1', { kind: 'delivered', receipt: filed[0] }));

    // The receipt suggests a note and nothing more: no draft, no approval, still the agent's turn.
    expect(stage(b)).toBe('needsAction');
    const note = suggestNote(caseOf(b))!;
    expect(note.body).toContain('ARC-777');
    expect(caseOf(b).drafts.filter(d => d.step === 'impactNote')).toEqual([]);
    expect(codes(await begin(b, 'impactNote'))).toEqual(['noDraft', 'noApproval']);
    expect(codes(draft(b, 'arc', 'again', 1))).toEqual(['codAlreadyConfirmed']);

    b = must(draft(b, 'impactNote', note.body));
    expect(codes(await begin(b, 'impactNote'))).toEqual(['noApproval']);
    b = must(await begin(must(await ok(b, 'impactNote')), 'impactNote'));
    b = must(recordReceipt(b, idOf(b), 'attempt-2', noteReceiptFor()));
    const q = modQueue(b, T, WARN);
    expect(q.counts.actions).toBe(0);
    expect(q.waiting.map(e => [e.modId, e.dueWarning])).toEqual([['M1', true]]);

    b = receive(recordMissing(b, idOf(b), T + H), codRow({ seenAt: T + 2 * H }));
    expect(stage(b)).toBe('waiting');
    b = receive(b, outcome({ effectiveAt: T + DAY }));
    expect(stage(b)).toBe('cleared');
    expect(filed).toHaveLength(1);
  });
  it('allows another try only after proof of non-delivery and a fresh approval', async () => {
    let b = await arcStarted();
    b = must(recordTimeout(b, idOf(b), 'attempt-1'));
    expect(codes(reconcile(b, idOf(b), 'attempt-1', { kind: 'notDelivered', by: 'me', at: T, evidenceRef: '' }))).toEqual(['missingEvidence']);
    b = must(reconcile(b, idOf(b), 'attempt-1', { kind: 'notDelivered', by: 'me', at: T, evidenceRef: 'arc-history' }));
    expect(stage(b)).toBe('draft');
    expect(codes(await begin(b, 'arc'))).toEqual(['noApproval']);
    b = must(await begin(must(await ok(b, 'arc')), 'arc'));
    // A late receipt for the first try can't be pinned to either one, so it is held.
    expect(codes(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor()))).toEqual(['ambiguousReceipt']);
    b = must(recordReceipt(b, idOf(b), 'attempt-2', arcReceiptFor()));
    b = must(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor({ confirmationId: 'ARC-700' })));
    expect(modEntry(b, caseOf(b), T).review.map(h => h.code)).toEqual(['possibleDoubleDelivery']);
  });
  it('an unused earlier approval cannot be used for the retry', async () => {
    let b = must(await ok(must(await ok(must(draft(await ready(codRow()), 'arc', 'x')), 'arc')), 'arc'));
    b = must(await begin(b, 'arc'));
    b = must(reconcile(b, idOf(b), 'attempt-1', { kind: 'notDelivered', by: 'me', at: T, evidenceRef: 'arc-history' }));
    for (const approvalId of ['approval-1', 'approval-2']) expect(codes(await beginAttempt(b, idOf(b), { step: 'arc', approvalId, by: 'me', at: T, status: [pending()] }))).toEqual(['noApproval']);
  });
  it('two workers: only one attempt is saved, and a restart comes back to verify the receipt', async () => {
    const journal = createJournal(must(await ok(must(draft(await ready(codRow()), 'arc', 'x')), 'arc')));
    const [w1, w2] = [journal.read(), journal.read()];
    expect(journal.commit(w1.version, must(await begin(w1.board, 'arc')))).toBe(true);
    expect(journal.commit(w2.version, must(await begin(w2.board, 'arc')))).toBe(false);
    const after = journal.read().board;
    expect(caseOf(after).attempts).toHaveLength(1);
    expect(stage(after)).toBe('verifyReceipt');
    expect(codes(await begin(after, 'arc'))).toContain('verifyReceipt');
  });
  it('a repeated receipt changes nothing, and wrong ones are refused', async () => {
    const b = await arcStarted();
    for (const over of [{ policyNumber: '0099999' }, { insured: 'Someone Else' }, { modId: 'M2' }, { choice: 'Signed Amendment Only' }, { amountDueCents: 1 }, { channel: 'impact' as const }, { at: T - H }])
      expect(codes(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor(over)))).toEqual(['receiptMismatch']);
    const done = must(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor()));
    expect(must(recordReceipt(done, idOf(b), 'attempt-1', arcReceiptFor()))).toBe(done);
    expect(codes(recordReceipt(done, idOf(b), 'attempt-1', arcReceiptFor({ confirmationId: 'ARC-778' })))).toEqual(['secondReceipt']);
    expect(codes(reconcile(done, idOf(b), 'attempt-1', { kind: 'notDelivered', by: 'me', at: T, evidenceRef: 'x' }))).toEqual(['alreadyConfirmed']);
  });
  it('one confirmation cannot settle two MODs, and one that fits both is held', async () => {
    const other = codRow({ modId: 'M2' });
    let b = receive(await arcStarted(), other);
    b = must(await attachLetter(b, idOf(b, 'M2'), await letter(other)));
    b = must(draft(b, 'arc', 'x', 0, 'M2'));
    b = must(await approve(b, idOf(b, 'M2'), { step: 'arc', version: 1, by: 'me', at: T, status: [pending()] }));
    b = must(await beginAttempt(b, idOf(b, 'M2'), { step: 'arc', approvalId: 'approval-1', by: 'me', at: T, status: [pending()] }));
    expect(codes(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor()))).toEqual(['ambiguousReceipt']);
    b = must(recordReceipt(b, idOf(b), 'attempt-1', arcReceiptFor({ modId: 'M1' })));
    expect(codes(recordReceipt(b, idOf(b, 'M2'), 'attempt-1', arcReceiptFor()))).toEqual(['receiptUsed']);
    expect([stage(b), stage(b, 'M2')]).toEqual(['needsAction', 'verifyReceipt']);
  });
  it('the Impact note has to mention the ARC confirmation', async () => {
    const sent = await arcStarted();
    const b = must(draft(must(recordReceipt(sent, idOf(sent), 'attempt-1', arcReceiptFor())), 'impactNote', 'Done'));
    expect(codes(await ok(b, 'impactNote'))).toEqual(['missingConfirmation']);
  });
  it('a correction reopens the note without a second C.O.D., and flags a changed amount', async () => {
    const sent = await arcStarted();
    const start = must(recordReceipt(sent, idOf(sent), 'attempt-1', arcReceiptFor()));
    const again = (r: ModRow) => [r, outcome({ kind: 'correction', revision: 2, effectiveAt: T + DAY })].reduce(receive, start);
    const same = codRow({ revision: 2, issuedAt: T + DAY });
    let b = again(same);
    b = must(await attachLetter(b, idOf(b), await letter(same)));
    expect(stage(b)).toBe('needsAction');
    expect(codes(draft(b, 'arc', 'x'))).toEqual(['codAlreadyConfirmed']);
    expect(draft(b, 'impactNote', suggestNote(caseOf(b))!.body).ok).toBe(true);
    const changed = again(codRow({ revision: 2, issuedAt: T + DAY, amountDueCents: 9000 }));
    expect(modEntry(changed, caseOf(changed), T).review.map(h => h.code)).toEqual(['amountChangedAfterCod']);
  });
});

describe('RT99 is a person\u2019s job', () => {
  const figures = (over: Partial<Rt99Figures> = {}): Rt99Figures => ({ originalPremiumCents: 7000, offeredPremiumCents: 8450, originalFaceCents: 2_000_000, reducedFaceCents: 1_600_000,
    optionalCoverage: 'None', completeBy: '2027-01-12', returnInstructions: 'Return through Policy Issue', ...over });
  const offered = codRow({ rt99Offered: true });
  const prep = async (over: Partial<Rt99Figures> = {}) => { const b = await ready(offered); return prepareRt99(b, idOf(b), { offer: figures(), letter: figures(over), notes: '', by: 'me', at: T }); };
  it('lists missing and different figures and will not record the choice until they are settled', async () => {
    const b = must(await prep({ reducedFaceCents: null, offeredPremiumCents: 8500 }));
    expect(caseOf(b).rt99[0]).toMatchObject({ missing: ['reduced face amount'], differs: ['offered premium'], election: 'undecided' });
    expect(codes(updateRt99(b, idOf(b), { election: 'rt99' }))).toEqual(['rt99Figures']);
  });
  it('blocks the C.O.D. while undecided and stays on the queue through signature review', async () => {
    let b = must(await prep());
    expect(codes(draft(b, 'arc', 'x'))).toEqual(['rt99Open']);
    b = must(updateRt99(b, idOf(b), { election: 'rt99' }));
    b = must(updateRt99(b, idOf(b), { signature: 'inReview' }));
    expect(open(b)).toEqual(['M1']);
    const finish = { document: 'rt99' as const, by: 'me', at: T, evidenceRef: 'return-1' };
    expect(codes(recordHandled(b, idOf(b), finish))).toEqual(['rt99Open']);
    b = must(recordHandled(must(updateRt99(b, idOf(b), { signature: 'reviewed' })), idOf(b), finish));
    expect(stage(b)).toBe('waiting');
  });
  it('a declined RT99 goes back to the C.O.D.', async () => {
    let b = must(await prep());
    b = must(updateRt99(b, idOf(b), { election: 'declined' }));
    expect(draft(b, 'arc', 'x').ok).toBe(true);
  });
  it('never stands in for a signed amendment, and is refused when not offered', async () => {
    const b = await ready(row({ need: 'amendment', rt99Offered: true }));
    expect(codes(recordHandled(b, idOf(b), { document: 'rt99', by: 'me', at: T, evidenceRef: 'x' }))).toContain('wrongDocument');
    const plain = await ready(codRow());
    expect(codes(prepareRt99(plain, idOf(plain), { offer: figures(), letter: figures(), notes: '', by: 'me', at: T }))).toEqual(['rt99NotOffered']);
  });
});

describe('Production owns the queue, Today only links', () => {
  it('sorts by Complete By then amount at risk, keeps undated apart, and counts a shared risk once', () => {
    const exposure = (cents: number) => ({ period: '2027-01', cents });
    const b = boardOf([
      row({ modId: 'late', completeBy: '2027-01-20', exposure: exposure(9000) }), row({ modId: 'small', exposure: exposure(100) }), row({ modId: 'big', exposure: exposure(9000) }),
      row({ modId: 'undated', completeBy: null }),
    ]);
    const q = modQueue(b, T, WARN);
    expect(q.actions.map(e => e.modId)).toEqual(['big', 'small', 'late']);
    expect(q.undated.map(e => e.modId)).toEqual(['undated']);
    expect(q.exposureCents).toBe(9000);
    expect(todayLink(q)).toEqual({ page: 'production', filter: 'mods', actions: 4, policies: 1, checks: 0 });
  });
});
