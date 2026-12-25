// T-030: the nine failures Codex reproduced against the MOD module at 3c91c6c (George, 2026-12-24). Everything is made up.
// Each one failed at 3c91c6c and has to stay fixed. Neighboring cases are here too, so a fix can't be too narrow or too broad.
import { describe, expect, it } from 'vitest';
import {
  approve, attachLetter, beginAttempt, codHolds, destinationOf, emptyBoard, modEntry, receive, reconcile, recordMissing, recordReceipt, resolveAmountChange, saveDraft, sealLetter,
  settleRows, suggestNote, type SettleRow, type CodRequest, type LetterFields, type ModBoard, type ModRow, type PolicyLink, type Receipt, type Result, type StatusEvidence, type Step,
} from '../src/production/modWorkflow';

const H = 3_600_000, DAY = 24 * H, MIN = 60_000;
const T = Date.UTC(2027, 0, 10, 15);
const link: PolicyLink = { fictional: true, accountId: 'acct-1', carrier: 'Sample Life', agentId: 'me', writerId: 'W-100', clientId: 'client-1', insuredId: 'ins-1', insured: 'Test Person', applicationId: 'APP-1', policyNumber: '0012345' };
const row = (over: Partial<ModRow> = {}): ModRow => ({ fictional: true, type: 'row', accountId: 'acct-1', writerId: 'W-100', policyNumber: '0012345', insured: 'Test Person', modId: 'M1', revision: 1,
  issuedAt: T - 4 * DAY, seenAt: T - DAY, status: 'Assigned', need: 'cod', rt99Offered: false, amountDueCents: 1250, completeBy: '2027-01-12', summary: 'Made-up balance', exposure: null, ...over });
const fields = (r: ModRow): LetterFields => ({ carrier: 'Sample Life', writerId: r.writerId, policyNumber: r.policyNumber, insured: r.insured, modId: r.modId, revision: r.revision, need: r.need,
  amountDueCents: r.amountDueCents, completeBy: r.completeBy, pages: 1, blankPages: 0, duplicateFields: [] });
const seal = (r: ModRow, bytes = new TextEncoder().encode(`letter ${r.modId} ${r.revision}`)) => sealLetter({ fictional: true, bytes, receivedAt: T, by: 'me', fields: fields(r) });
const must = (r: Result): ModBoard => { if (!r.ok) throw new Error(r.holds.map(h => h.code).join(', ')); return r.board; };
const codes = (r: Result) => (r.ok ? [] : r.holds.map(h => h.code));
const caseOf = (b: ModBoard, modId = 'M1') => b.cases.find(c => c.modId === modId)!;
const id = (b: ModBoard, modId = 'M1') => caseOf(b, modId).id;
const pending: StatusEvidence[] = [{ applicationId: 'APP-1', policyNumber: '0012345', status: 'pending', asOf: T - H, evidenceRef: 'aws-1' }];
const cod = (over: Partial<CodRequest> = {}): CodRequest => ({ amountDueCents: 1250, clientAccepted: true, call: { numberCalled: '555-0100', at: T - 2 * H, reached: 'Test Person', relationship: 'Self' },
  recode: false, recodeProof: null, bankChange: false, bankAuthorization: false, ...over });
const arc = (over: Partial<Receipt> = {}): Receipt => ({ channel: 'arc', confirmationId: 'ARC-123', policyNumber: '0012345', insured: 'Test Person', modId: null, choice: 'C.O.D. Only', amountDueCents: 1250, at: T + MIN, ...over });
const withLetter = async (b: ModBoard, r: ModRow) => must(await attachLetter(b, id(b, r.modId!), await seal(r)));
const ready = (...rows: ModRow[]) => rows.reduce(async (p, r) => withLetter(receive(await p, r), r), Promise.resolve(emptyBoard('me', [link])));
const draft = (b: ModBoard, step: Step, body: string, modId = 'M1', baseVersion = 0, c: CodRequest = cod()) =>
  saveDraft(b, id(b, modId), { step, destination: destinationOf(caseOf(b, modId), step), body, cod: step === 'arc' ? c : null, by: 'me', at: T, baseVersion });
const ok = (b: ModBoard, step: Step, version = 1, modId = 'M1', at = T) => approve(b, id(b, modId), { step, version, by: 'me', at, status: pending });
const begin = (b: ModBoard, step: Step, modId = 'M1', at = T) => beginAttempt(b, id(b, modId), { step, approvalId: caseOf(b, modId).approvals.at(-1)?.id ?? 'none', by: 'me', at, status: pending });
const started = async (b: ModBoard, modId = 'M1') => must(await begin(must(await ok(must(draft(b, 'arc', 'Delivery', modId)), 'arc', 1, modId)), 'arc', modId));
const confirmed = async () => { const b = await started(await ready(row())); return must(recordReceipt(b, id(b), 'attempt-1', arc())); };

describe('Codex probe 1: the amount changes after ARC confirmed', () => {
  const r2 = row({ revision: 2, issuedAt: T + H, seenAt: T + H, amountDueCents: 3250 });
  it('blocks the draft, the approval and the attempt until a person settles it', async () => {
    const b = await withLetter(receive(await confirmed(), r2), r2);
    expect(modEntry(b, caseOf(b), T).stage).toBe('review');
    expect(suggestNote(caseOf(b))).toBeNull();
    expect(codes(draft(b, 'impactNote', 'C.O.D. done, ARC-123'))).toEqual(['amountChangedAfterCod']);
    const c = caseOf(b);   // even a draft that got in some other way
    const forced: ModBoard = { ...b, cases: [{ ...c, drafts: [...c.drafts, { step: 'impactNote', round: 'r2', version: 9, destination: destinationOf(c, 'impactNote'), body: 'ARC-123', cod: null, by: 'me', at: T }] }] };
    expect(codes(await ok(forced, 'impactNote', 9))).toContain('amountChangedAfterCod');
    expect(codes(await begin(forced, 'impactNote'))).toContain('amountChangedAfterCod');
  });
  it('blocks a note approved before the change', async () => {
    let b = await confirmed();
    b = must(await ok(must(draft(b, 'impactNote', 'C.O.D. done, ARC-123')), 'impactNote'));
    b = await withLetter(receive(b, r2), r2);
    expect(codes(await begin(b, 'impactNote'))).toEqual(expect.arrayContaining(['amountChangedAfterCod', 'noApproval']));
  });
  it('opens again only with dated proof, and only for that amount', async () => {
    let b = await withLetter(receive(await confirmed(), r2), r2);
    expect(codes(resolveAmountChange(b, id(b), { by: 'me', at: T + 2 * H, evidenceRef: ' ' }))).toEqual(['missingEvidence']);
    expect(codes(resolveAmountChange(b, id(b), { by: 'me', at: T, evidenceRef: 'call-1' }))).toEqual(['evidenceTooEarly']);
    b = must(resolveAmountChange(b, id(b), { by: 'me', at: T + 2 * H, evidenceRef: 'call-1' }));
    expect(draft(b, 'impactNote', 'C.O.D. done, ARC-123').ok).toBe(true);
    const r3 = row({ revision: 3, issuedAt: T + 3 * H, seenAt: T + 3 * H, amountDueCents: 4000 });
    b = await withLetter(receive(b, r3), r3);
    expect(codes(draft(b, 'impactNote', 'C.O.D. done, ARC-123'))).toEqual(['amountChangedAfterCod']);
  });
});

describe('Codex probe 2: an approval is for one case, revision and draft', () => {
  const n1 = row({ need: 'note', amountDueCents: null }), n2 = row({ need: 'note', amountDueCents: null, revision: 2, issuedAt: T, seenAt: T, summary: 'Different question' });
  it('approving what was on screen for r1 does not approve the first draft for r2', async () => {
    let b = must(draft(await ready(n1), 'impactNote', 'Answer to r1'));
    b = must(draft(await withLetter(receive(b, n2), n2), 'impactNote', 'Unrelated answer to r2'));
    expect(caseOf(b).drafts.map(d => [d.round, d.version])).toEqual([['r1', 1], ['r2', 2]]);
    expect(codes(await ok(b, 'impactNote', 1))).toEqual(['draftChanged']);
    b = must(await ok(b, 'impactNote', 2));
    expect(caseOf(b).approvals.at(-1)).toMatchObject({ caseId: id(b), round: 'r2', version: 2 });
  });
  it('an r1 approval cannot start an r2 attempt, or one on another MOD', async () => {
    const m2 = row({ need: 'note', amountDueCents: null, modId: 'M2' });
    let b = must(await ok(must(draft(await ready(n1, m2), 'impactNote', 'Answer')), 'impactNote'));
    b = must(draft(b, 'impactNote', 'Answer', 'M2'));
    const use = (x: ModBoard, modId: string) => beginAttempt(x, id(x, modId), { step: 'impactNote', approvalId: caseOf(x).approvals[0].id, by: 'me', at: T });
    expect(codes(await use(b, 'M2'))).toEqual(['noApproval']);
    b = must(draft(await withLetter(receive(b, n2), n2), 'impactNote', 'Answer'));
    expect(codes(await use(b, 'M1'))).toEqual(['noApproval']);
  });
});

describe('Codex probe 3: proof of non-delivery has to come after the attempt', () => {
  it.each([[T - 1, ['evidenceTooEarly']], [NaN, ['evidenceTooEarly']], [T + MIN, []]])('checked at %s', async (at, want) => {
    const b = await started(await ready(row()));
    expect(codes(reconcile(b, id(b), 'attempt-1', { kind: 'notDelivered', by: 'me', at, evidenceRef: 'arc-history' }))).toEqual(want);
  });
});

describe('Codex probe 4: one confirmation settles one MOD, however it is typed', () => {
  it.each([' ARC-123', 'ARC-123 ', 'ARC-123\n', 'ARC-123\u00a0', 'ARC-123\u200b', 'arc-123', 'ARC 123', 'ARC\u2013123'])('refuses %j on a second MOD', async confirmationId => {
    let b = await started(await started(await ready(row(), row({ modId: 'M2', amountDueCents: 1250 }))), 'M2');
    b = must(recordReceipt(b, id(b), 'attempt-1', arc({ modId: 'M1' })));
    expect(codes(recordReceipt(b, id(b, 'M2'), 'attempt-1', arc({ modId: 'M2', confirmationId })))).toEqual(['receiptUsed']);
  });
  it('the same receipt again, with spaces, is still the same receipt', async () => {
    const b = await confirmed();
    expect(must(recordReceipt(b, id(b), 'attempt-1', arc({ confirmationId: ' ARC-123 ' })))).toBe(b);
  });
  it('an invisible-only confirmation number is missing', async () => {
    const b = await started(await ready(row()));
    expect(codes(recordReceipt(b, id(b), 'attempt-1', arc({ confirmationId: '\u200b ' })))).toEqual(['missingIdentifier']);
  });
});

describe('Codex probe 5: the note has to name the exact confirmation', () => {
  it.each([['Confirmation ARC-1234.', false], ['Confirmation XARC-123.', false], ['ARC-123-4', false], ['ARC-123.5', false],
    ['Confirmation ARC-123.', true], ['(ARC-123)', true], ['arc-123, thank you', true], ['ARC-1234 was wrong. It is ARC-123', true]])('%s', async (body, good) => {
    const b = must(draft(await confirmed(), 'impactNote', body));
    expect(codes(await ok(b, 'impactNote'))).toEqual(good ? [] : ['missingConfirmation']);
  });
});

describe('Codex probe 6: an empty letter is not a letter', () => {
  it.each([['no bytes', new Uint8Array()], ['only spaces', new TextEncoder().encode(' \n\t')], ['only zeros', new Uint8Array(8)]])('refuses %s', async (_n, bytes) => {
    const b = receive(emptyBoard('me', [link]), row()), l = await seal(row(), bytes);
    expect(codes(await attachLetter(b, id(b), l))).toEqual(['emptyLetter']);
    const forced: ModBoard = { ...b, cases: [{ ...caseOf(b), letters: [l] }] };
    expect(codes(draft(forced, 'arc', 'x'))).toEqual(['noLetter']);
  });
});

describe('Codex probe 7: the client call already happened', () => {
  it.each([[T + 1, ['callInFuture']], [T + DAY, ['callInFuture']], [NaN, ['callDetails']], [T, []]])('call at %s', async (at, want) => {
    const b = await ready(row()), c = cod({ call: { ...cod().call, at } });
    expect(codHolds(caseOf(b), c, pending, T).map(h => h.code)).toEqual(want);
    expect(codes(await ok(must(draft(b, 'arc', 'x', 'M1', 0, c)), 'arc'))).toEqual(want);
  });
});

describe('Codex probes 8 and 9: what a settled row carries', () => {
  const base: SettleRow = { id: 'mod', kind: 'mod', source: 'mods', openedAt: T - 4 * DAY, dueAt: T + DAY, seenAt: T, summary: 'x' };
  const both = (a: SettleRow, b: SettleRow) => [[a, b], [b, a]];
  it('r2 does not inherit that r1 was answered', () => {
    for (const rows of both({ ...base, revision: 1, respondedAt: T }, { ...base, revision: 2, seenAt: T + H, respondedAt: null })) expect(settleRows(rows).rows[0]).toMatchObject({ revision: 2, respondedAt: null });
    for (const rows of both({ ...base, revision: 2, respondedAt: T }, { ...base, revision: 2, seenAt: T + H })) expect(settleRows(rows).rows[0].respondedAt).toBe(T);
  });
  it('a row that is listed again is not missing any more', () => {
    for (const rows of both({ ...base, missingSince: T + H }, { ...base, seenAt: T + 2 * H })) expect(settleRows(rows).rows[0].missingSince).toBeNull();
    for (const rows of both({ ...base, missingSince: T + H }, { ...base, seenAt: T + H, missingSince: null })) expect(settleRows(rows).rows[0].missingSince).toBeNull();
    expect(settleRows([{ ...base, seenAt: T + 2 * H, missingSince: T + H }]).rows[0].missingSince).toBeNull();
    for (const rows of both({ ...base, missingSince: T + H }, { ...base, seenAt: T - H })) expect(settleRows(rows).rows[0].missingSince).toBe(T + H);
  });
  it('the same on the MOD board, and it can go missing again', () => {
    const miss = (b: ModBoard) => modEntry(b, caseOf(b), T).missingSince;
    let b = recordMissing(receive(emptyBoard('me', [link]), row()), id(receive(emptyBoard('me', [link]), row())), T + H);
    expect(miss(b)).toBe(T + H);
    b = receive(b, row({ seenAt: T + 2 * H }));
    expect(miss(b)).toBeNull();
    expect(caseOf(b).missingSince).toEqual([T + H]);
    expect(miss(recordMissing(b, id(b), T + 3 * H))).toBe(T + 3 * H);
  });
});
