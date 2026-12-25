// One block per finding in PRODUCTION_RECEIPTS_REVIEW.md (T-030). Each failed at f29ce40. Fictional data only.
import { describe, expect, it } from 'vitest';
import { fingerprinter, RECEIPTS_OFF, type MailboxGrant } from '../src/production/receipts/access';
import { gmailReader } from '../src/production/receipts/gmail';
import { matchReply, submissions, verifyCase, type CaseProof } from '../src/production/receipts/match';
import { facetsOf, readMessage } from '../src/production/receipts/read';
import { reviewList } from '../src/production/receipts/review';
import { reconcileGap, syncReceipts, type SyncDeps } from '../src/production/receipts/sync';
import { refOf, type ReceiptRecord } from '../src/production/receipts/types';
import { ARC, authFor, copy, DAY, FakeGmail, FakeStore, FORM, grant, LABEL, mail, NOW, PI, reply, SECRET, SOURCES, TITLE, viewer, WHO, type FormValues, type Mail } from './fixtures/receipts/mail';

const ON = { ...RECEIPTS_OFF, enabled: true };
const with_ = (o: Partial<FormValues>): FormValues => ({ ...FORM, ...o });
/** A run whose consent can be changed at any moment, inside and outside the store. */
function setup(g: FakeGmail, o: Partial<SyncDeps> = {}) {
  const store = new FakeStore(), box = { grants: [grant()] as MailboxGrant[] };
  store.grants = () => box.grants;
  const deps: SyncDeps = { who: WHO, grants: async () => box.grants, reader: gmailReader(g.get), store, sources: SOURCES, sends: [], secret: SECRET, now: () => NOW, ...o };
  return { g, store, box, deps, run: (cfg: Partial<typeof ON> = {}) => syncReceipts(deps, { ...ON, ...cfg }) };
}
const KEY = viewer().grantKeys;
const read = (m: Mail, mailboxId = 'box-1', agentId = 'agent-a'): ReceiptRecord => readMessage({ id: m.id, at: m.at, labelIds: m.labelIds, payload: m.payload },
  SOURCES[m.payload.headers!.find(h => h.name === 'From')!.value.includes(PI) ? 1 : 0], { agentId, mailboxId, grantKey: KEY[mailboxId === 'box-1' ? 0 : 1] }, ['0A417'], fingerprinter(SECRET, agentId))!;
const fp = fingerprinter(SECRET, 'agent-a');
const proofs = (r: ReceiptRecord, mod: Partial<Extract<CaseProof, { about: 'mod' }>> = {}): CaseProof[] => {
  const base = { copy: refOf(r), source: 'impact' as const, evidenceRef: 'impact:row-7', by: 'agent-a', at: NOW, policyNumber: '00123456' };
  return [{ ...base, about: 'insured', insured: 'Testa Sample', insuredId: 'ins-1' }, { ...base, about: 'writer', agentNumber: '0A417', writerId: 'w-1' },
    { ...base, about: 'mod', modId: 'MOD-1', revision: 2, attemptId: 'try-1', insuredId: 'ins-1', writerId: 'w-1', completeBy: null, ...mod }];
};
const list = (records: ReceiptRecord[], p: CaseProof[], today = '2026-12-24') => reviewList(viewer(), records, p, today, fp);
const c1 = read(copy('c1')), SAYS = 'COD received. The signed amendment is still required.';

describe('1 · one authorization for the whole run', () => {
  const changes: [string, Partial<MailboxGrant>][] = [['label', { labelId: 'Label_new' }], ['address', { address: 'new@mail.example' }], ['writers', { writerNumbers: ['0B900'] }], ['more writers', { writerNumbers: ['0A417', '0B900'] }], ['version', { version: 2 }]];
  it.each(changes)('stops when the %s changes after the headers, before the body', async (_n, o) => {
    const s = setup(new FakeGmail(copy('m1')));
    s.g.before = (_p, q) => { if (q.format === 'metadata') s.box.grants = [grant(o)]; };
    expect(await s.run()).toMatchObject({ status: 'denied', reason: 'grantChanged', added: 0 });
    expect(s.g.bodiesRead()).toEqual([]); expect(s.store.rows.size).toBe(0);
  });
  it.each(changes)('saves nothing when the %s changes while the body is being read', async (_n, o) => {
    const s = setup(new FakeGmail(copy('m1')));
    s.g.before = (_p, q) => { if (q.format === 'full') s.box.grants = [grant(o)]; };
    expect(await s.run()).toMatchObject({ status: 'denied', added: 0 }); expect(s.store.rows.size).toBe(0);
  });
  it('checks again inside every write', async () => {
    for (let at = 1; at <= 3; at++) {   // 1 = first position, 2 = the record, 3 = the finished position
      const s = setup(new FakeGmail(copy('m1'))); let n = 0;
      s.store.beforeWrite = () => { if (++n === at) s.box.grants = [grant({ writerNumbers: ['0B900'] })]; };
      const out = await s.run(); expect(out, `write ${at}`).toMatchObject({ status: 'denied', added: at === 3 ? 1 : 0, updated: 0 });
      expect(s.store.rows.size, `write ${at}`).toBe(at === 3 ? 1 : 0);
      expect(s.store.cursors.size ? s.store.cursor().historyId : null).toBeNull();
    }
  });
  it('stops after a listing during which consent was taken back, even for an empty page', async () => {
    for (const mails of [[copy('m1')], []]) {
      const s = setup(new FakeGmail(...mails)); s.store.grants = null;
      s.g.before = p => { if (p === 'messages') s.box.grants = [grant({ revokedAt: NOW })]; };
      expect(await s.run()).toMatchObject({ status: 'denied', reason: 'revoked' });
      expect(s.g.log.some(l => l.path.startsWith('messages/'))).toBe(false);
      expect(s.store.cursor().historyId).toBeNull();
    }
  });
  it('starts over under a new consent and keeps its records apart', async () => {
    const s = setup(new FakeGmail(copy('m1'), copy('theirs', with_({ agent: '0B900' })))); await s.run();
    expect(s.store.all().map(r => r.messageId)).toEqual(['m1']);
    s.box.grants = [grant({ version: 2, writerNumbers: ['0A417', '0B900'] })];
    expect(await s.run()).toMatchObject({ status: 'done', added: 2 });
    const now = viewer('agent-a', s.box.grants).grantKeys;
    expect(s.store.all().filter(r => now.includes(r.grantKey)).map(r => r.messageId).sort()).toEqual(['m1', 'theirs']);
    // Only records of the live consent are shown.
    expect(reviewList(viewer('agent-a', s.box.grants), s.store.all(), [], '2026-12-24', fp).submissions).toHaveLength(2);
    expect(reviewList(viewer('agent-a', []), s.store.all(), [], '2026-12-24', fp).submissions).toEqual([]);
  });
  it('needs a real consent version', async () => {
    for (const version of [0, -1, 1.5, undefined as unknown as number]) expect(await setup(new FakeGmail(copy('m1')), { grants: async () => [grant({ version })] }).run()).toMatchObject({ status: 'denied', reason: 'noVersion' });
  });
  it('checks the account again before asking for the next page', async () => {
    const s = setup(new FakeGmail(copy('m1'), copy('m2', with_({ policy: '00222222' }))));
    s.store.beforeWrite = () => { if (s.store.rows.size) s.g.address = 'someone.else@mail.example'; };
    expect((await s.run({ pageSize: 1 })).status).toBe('wrongMailbox');
    expect(s.g.log.filter(l => l.path === 'messages')).toHaveLength(1);
  });
  it('stops if the connection turns out to be another mailbox half way', async () => {
    const s = setup(new FakeGmail(...[1, 2, 3].map(i => copy(`m${i}`, with_({ policy: `0012345${i}` })))));
    s.g.before = (_p, q) => { if (q.format === 'full') s.g.address = 'someone.else@mail.example'; };
    expect((await s.run({ pageSize: 1 })).status).toBe('wrongMailbox');
    expect(s.store.cursor().historyId).toBeNull();
  });
});

describe('2 · proofs and reopen requests belong to one owner', () => {
  it('does not let one agent\u2019s proof verify another agent\u2019s submission', () => {
    const b = read(copy('c1'), 'box-1', 'agent-b'), fpB = fingerprinter(SECRET, 'agent-b');
    expect(verifyCase(b, [refOf(b)], proofs(c1), fpB).verified).toBe(false);
    expect(verifyCase(b, [refOf(b)], proofs(b), fpB).verified).toBe(true);
    const old = { ...c1, grantKey: 'older-consent' };
    expect(verifyCase(c1, [refOf(c1)], proofs(old), fp).verified).toBe(false);
  });
  it('does not mix two consents for one mailbox', () => {
    const r = read(reply('r', SAYS)), old = { ...c1, grantKey: 'older-consent' };
    expect(matchReply(r, [c1, r]).state).toBe('candidate'); expect(matchReply(r, [old, r]).state).toBe('noMatch'); expect(matchReply(r, [old, c1, r]).state).toBe('candidate');
  });
  it('is not upset by another agent\u2019s proof, but is by its own', () => {
    const b = read(copy('other'), 'box-1', 'agent-b'), mine = read(copy('c2', with_({ time: '4:00 PM' })));
    expect(verifyCase(c1, [refOf(c1)], [...proofs(c1), ...proofs(b)], fp).verified).toBe(true);
    expect(verifyCase(c1, [refOf(c1)], [...proofs(c1), ...proofs(mine)], fp)).toMatchObject({ verified: false, problems: ['conflictingProof'] });
    expect(verifyCase(c1, [refOf(c1)], [...proofs(c1), ...proofs(c1, { revision: 3 })], fp)).toMatchObject({ verified: false, problems: ['conflictingProof'] });
  });
  const reopen = (id: string, body: string) => mail(id, { subject: 'Reopen Request - 00123456', text: `Reopen Request\n\n${body}` });
  const FULL = 'Policy Number: 00123456\nAgent Number: 0A417\nInsured: Testa Sample';
  it('never lists a reopen request that does not show this agent\u2019s writer', () => {
    for (const body of ['', 'Policy Number: 00123456', 'Agent Number: ??']) {
      const r = read(reopen('hidden-1', body)), l = list([r], proofs(r));
      expect(l.reopenRequests, body).toEqual([]); expect(l.held, body).toEqual([]); expect(l.quarantined, body).toBe(1);
      expect(JSON.stringify(l), body).not.toContain('hidden-1');
    }
    // Only the subject says so, or it is only quoted.
    for (const [subject, text] of [['Reopen Request - 00123456', 'Please see the subject.'], ['RE: question', 'Hello\n\n> Reopen Request\n> Policy Number: 00123456']]) {
      const r = read(mail('hidden-2', { subject, text })), l = list([r], proofs(r));
      expect([l.quarantined, JSON.stringify(l).includes('hidden-2')], text).toEqual([1, false]);
    }
    const theirs = reopen('open', FULL.replace('0A417', '0B900'));
    expect(readMessage({ id: 'open', at: NOW, labelIds: [LABEL], payload: theirs.payload }, SOURCES[0], { ...WHO, grantKey: KEY[0] }, ['0A417'], fp)).toBeNull();
  });
  it('holds a reopen request until the writer and the case are both proved', () => {
    const r = read(reopen('open', FULL));
    expect(r).toMatchObject({ kind: 'reopenRequest', holds: [] });
    expect(list([r], [])).toMatchObject({ reopenRequests: [], held: [{ ref: refOf(r), holds: ['caseUnproven'] }] });
    expect(list([r], proofs(r))).toMatchObject({ reopenRequests: [{ ref: refOf(r), modId: 'MOD-1', revision: 2 }], held: [] });
  });
  it('does not list a delivery copy or reply that hides its writer', () => {
    const { agent: _a, ...rest } = FORM, l = list([read(copy('c9', rest)), read(reply('r9', SAYS, rest))], []);
    expect(l).toMatchObject({ submissions: [], held: [], quarantined: 2 }); expect(JSON.stringify(l)).not.toMatch(/c9|r9/);
  });
});

describe('3 · conflicts, seconds and deadlines stay visible', () => {
  const same = { messageId: '<same@arc.example>' };
  const a = read(copy('a', FORM, same)), badSubject = read(copy('b', FORM, { ...same, subject: `${TITLE} - 00999999` }), 'box-2');
  it('keeps the holds of both copies, in either order', () => {
    const p = proofs(a, { completeBy: '2027-02-01' }), r = read(reply('r', 'COD received.'));
    for (const records of [[a, badSubject, r], [badSubject, r, a], [r, a, badSubject]]) {
      const [s, ...rest] = list(records, p).submissions;
      expect(rest).toEqual([]);
      expect(s).toMatchObject({ status: 'needsReview', conflict: true, link: { verified: false } });
      expect(s.holds).toEqual(expect.arrayContaining(['subjectPolicyDiffers', 'copiesDisagree']));
      expect(s.evidence.map(e => e.ref).sort()).toEqual([refOf(a), refOf(badSubject)].sort());
      expect(matchReply(r, records).state).toBe('conflict');
    }
    const later = { ...a, at: a.at + 1 };
    expect(submissions([later, badSubject])[0].copy.holds).toEqual(submissions([badSubject, later])[0].copy.holds);
  });
  it('also counts the same email read as something else', () => {
    const odd: ReceiptRecord = { ...badSubject, kind: 'unknown', holds: ['unreadableBody'], fields: null };
    expect(list([a, odd], proofs(a)).submissions[0]).toMatchObject({ status: 'needsReview', link: { verified: false } });
  });
  it('never verifies a held copy, or one of two that could be the same', () => {
    const held = read(copy('h', FORM, { subject: TITLE }));
    expect(list([held], proofs(held)).submissions[0]).toMatchObject({ status: 'needsReview', link: { verified: false } });
    expect(verifyCase(held, [refOf(held)], proofs(held), fp)).toMatchObject({ verified: false, problems: ['heldCopy'] });
    const twin = read(copy('c2', FORM, { subject: `${TITLE} - 00999999` }));
    for (const s of list([c1, twin], proofs(c1)).submissions) expect(s).toMatchObject({ status: 'needsReview', link: { verified: false } });
  });
  it('keeps the seconds of a call', () => {
    const at = (time: string) => with_({ time });
    expect(matchReply(read(reply('r', SAYS, at('2:05:59 PM'))), [read(copy('c', at('2:05:00 PM')))])).toMatchObject({ state: 'noMatch', differs: ['callTime'] });
    expect(matchReply(read(reply('r', SAYS, at('2:05 PM'))), [read(copy('c', at('2:05:00 PM')))]).state).not.toBe('candidate');
    expect(matchReply(read(reply('r', SAYS, at('2:05:59 PM'))), [read(copy('c', at('14:05:59')))]).state).toBe('candidate');
    expect(read(copy('c', at('2:05:60 PM'))).holds).toContain('unreadableField');
  });
  it('refuses a deadline it cannot read instead of leaving it out', () => {
    for (const completeBy of ['12/25/2026', '2026-02-30', '', 'Friday', undefined as unknown as string])
      expect(list([c1], proofs(c1, { completeBy })).submissions[0], String(completeBy)).toMatchObject({ link: { verified: false, problems: ['badDeadline'] }, due: 'unreadable', status: 'needsReview' });
    expect(list([c1], proofs(c1, { completeBy: '2026-12-25' }), 'today').submissions[0].due).toBe('unreadable');
  });
  it('shows an overdue date even while the case is unproved or two proofs disagree', () => {
    const [, , mod] = proofs(c1, { completeBy: '2026-12-20' });
    expect(list([c1], [mod]).submissions[0]).toMatchObject({ due: 'overdue', completeBy: '2026-12-20', link: { verified: false }, status: 'needsReview' });
    expect(list([c1], [...proofs(c1, { completeBy: '2027-03-01' }), mod]).submissions[0]).toMatchObject({ due: 'overdue', status: 'needsReview' });
  });
  it('does not show "waiting" while a held reply could be about the submission', () => {
    const r = read(reply('r', 'COD rejected.', FORM, { subject: 'RE: question' }));
    expect(list([c1, r], proofs(c1)).submissions[0]).toMatchObject({ status: 'needsReview', heldReplies: [refOf(r)] });
  });
});

describe('4 · what a reply really says', () => {
  const done = ['received', 'notRequired'];
  it.each([
    ['COD was not waived.', 'outstanding', 'notMentioned'],
    ['The COD hasn\u2019t been waived.', 'outstanding', 'notMentioned'],
    ['COD received instead of signed amendment.', 'received', 'outstanding'],
    ['COD received without the signed amendment.', 'received', 'outstanding'],
    ['COD was received and rejected.', 'rejected', 'notMentioned'],
    ['COD received. It was rejected.', 'rejected', 'notMentioned'],
    ['COD received and amendment rejected.', 'received', 'rejected'],
    ['The COD and the signed amendment were rejected.', 'rejected', 'rejected'],
    ['The amendment was not accepted.', 'notMentioned', 'rejected'],
    ['Neither the COD nor the amendment was received.', 'unclear', 'unclear'],
    ['We have not received the COD or the amendment.', 'unclear', 'unclear'],
    ['The COD was waived.', 'notRequired', 'notMentioned'],
    ['We received your COD.', 'received', 'notMentioned'],
    ['We have received the COD and the signed amendment.', 'received', 'received'],
  ])('%s', (says, cod, amendment) => expect(facetsOf([says])).toMatchObject({ cod, amendment }));
  it.each(['We received your email about the COD.', 'COD request received.', 'COD form received.', 'COD received for policy 00999999.', 'COD received in error.', 'COD received, please disregard.',
    'COD received. Correction, that was another policy.', 'COD received unsigned.', 'Someone else received the COD.', 'The COD is not required until Friday.', 'COD was received but it was not signed.', 'COD received? ', 'COD was not received or waived.',
    'COD received. Please disregard my last email.', 'I doubt the COD was received.', 'COD was reportedly received.'])('never reads "%s" as finished', says => expect(done).not.toContain(facetsOf([says]).cod));
  it.each(['Amendment letter received.', 'Unsigned amendment received.', 'The amendment request was received.', 'The COD, not the amendment, was received.', 'Everything was received except the amendment.', 'The amendment was received for the other insured.'])(
    'never reads "%s" as a finished amendment', says => expect(done).not.toContain(facetsOf([says]).amendment));
  it.each(['It bounced.', 'The document is illegible.', 'Check was returned NSF.', 'Signature does not match.', 'We need a new one.', 'Wrong policy.', 'Wrong Amount', 'Unable to process.', 'Actually no.', 'Illegible', 'NOT ACCEPTED', 'Please resubmit.',
    'Hello, it is blank.', 'The wrong payment has been processed.', 'Both are still needed.', 'Please see attached.'])('does not read "COD received. %s" as finished', then => {
    expect(done).not.toContain(facetsOf([`COD received. ${then}`]).cod); expect(done).not.toContain(facetsOf([`Amendment received. ${then}`]).amendment);
    expect(done).not.toContain(facetsOf(['COD received.', '', then]).cod);
  });
  it.each([['If the COD was rejected, call us.', 'unclear', 'notMentioned'], ['Was the COD not received?', 'unclear', 'notMentioned'], ['Amendment received. Disregard the COD.', 'unclear', 'unclear']])('%s', (says, cod, amendment) => expect(facetsOf([says])).toMatchObject({ cod, amendment }));
  it('puts "both were rejected" on both documents', () => expect(facetsOf(['COD received. Amendment received. Both were rejected.'])).toMatchObject({ cod: 'rejected', amendment: 'rejected' }));
  it('still reads a receipt with a greeting, a signature and an ordinary next step', () => {
    expect(facetsOf(['Hi Testa,', '', 'COD received. The signed amendment is still required.', '', 'Thank you,', 'Jo Example', 'Policy Issue Department', '(555) 555-0100'])).toMatchObject({ cod: 'received', amendment: 'outstanding' });
    expect(facetsOf(['COD received. Your request has been routed to underwriting for review.'])).toMatchObject({ cod: 'received', signals: ['routedForReview'] });
  });
  it('keeps a rejection open on the review list, before and after a receipt', () => {
    const got = read(reply('r1', 'COD received.')), no = read(reply('r2', 'COD was received and rejected.', FORM, { at: NOW - DAY })), again = read(reply('r3', 'COD received.', FORM, { at: NOW }));
    expect(list([c1, got, no], proofs(c1)).submissions[0]).toMatchObject({ cod: 'rejected', status: 'needsReview' });
    expect(list([c1, got, no, again], proofs(c1)).submissions[0]).toMatchObject({ cod: 'conflicting', status: 'needsReview' });
  });
  it('does not call a rejected request processed', () => expect(facetsOf(['Your request has been processed and rejected.']).signals).toEqual([]));
});

describe('5 · missed mail and bad answers', () => {
  async function expired() {
    let now = NOW; const s = setup(new FakeGmail(copy('m1')), { now: () => now }); await s.run();
    s.g.position = 5000; s.g.oldest = 4000; now = NOW + 2 * DAY;
    // Received three days before the last scan, labelled only now.
    s.g.mail.push(copy('late', with_({ policy: '00222222' }), { at: NOW - 3 * DAY }));
    return s;
  }
  it('finds older mail labelled during a history gap, and keeps the gap visible until it is reconciled', async () => {
    const s = await expired();
    expect(await s.run()).toMatchObject({ status: 'done', resynced: true, gap: true, openGaps: 1, added: 1 });
    for (let i = 0; i < 3; i++) expect(await s.run()).toMatchObject({ status: 'done', resynced: false, gap: true, openGaps: 1 });
    const gap = s.store.cursor().gaps[0];
    expect(await reconcileGap(s.deps, gap, { by: '', evidenceRef: 'x' }, ON)).toBe('refused');
    expect(await reconcileGap(s.deps, { ...gap, to: gap.to + 1 }, { by: 'agent-a', evidenceRef: 'note-1' }, ON)).toBe('refused');
    expect(await reconcileGap(s.deps, gap, { by: 'agent-a', evidenceRef: 'note-1' })).toBe('refused');
    s.box.grants = []; expect(await reconcileGap(s.deps, gap, { by: 'agent-a', evidenceRef: 'note-1' }, ON)).toBe('refused');
    s.box.grants = [grant()]; expect(await reconcileGap(s.deps, gap, { by: 'agent-a', evidenceRef: 'note-1' }, ON)).toBe('reconciled');
    expect(await s.run()).toMatchObject({ gap: false, openGaps: 0 });
    expect(s.store.cursor().reconciled).toMatchObject([{ by: 'agent-a', evidenceRef: 'note-1' }]);
  });
  it('keeps the gap when a run is interrupted or the consent is renewed', async () => {
    const s = await expired(); await s.run();
    s.g.before = p => (p === 'history' ? 503 : undefined); expect(await s.run()).toMatchObject({ status: 'interrupted', gap: true });
    s.g.before = () => {}; s.box.grants = [grant({ version: 2 })]; expect(await s.run()).toMatchObject({ status: 'done', gap: true });
  });
  it.each<[string, unknown]>([['nothing', null], ['a list', []], ['an empty object', {}], ['history as text', { historyId: '1002', history: 'x' }], ['history as an object', { historyId: '1002', history: {} }], ['a record without an ID', { historyId: '1002', history: [{ messagesAdded: [{ message: { id: 'n1' } }] }] }],
    ['added mail as text', { historyId: '1002', history: [{ id: '1001', messagesAdded: 'x' }] }], ['added mail without an ID', { historyId: '1002', history: [{ id: '1001', messagesAdded: [{ message: {} }] }] }],
    ['a number as next page', { historyId: '1002', history: [], nextPageToken: 5 }], ['a position that is not a number', { historyId: 'later', history: [] }], ['a position going backwards', { historyId: '5', history: [] }]])('does not move past a history answer that is %s', async (_n, bad) => {
    const s = setup(new FakeGmail(copy('m1'))); await s.run(); s.g.arrive(copy('n1', with_({ policy: '00333333' })));
    s.g.answer = (p, _q, j) => (p === 'history' ? bad : j);
    expect(await s.run()).toMatchObject({ status: 'interrupted', reason: 'malformed' });
    expect(s.store.cursor().historyId).toBe('1000');
    s.g.answer = (_p, _q, j) => j; expect(await s.run()).toMatchObject({ status: 'done', added: 1 });
  });
  it.each<[string, unknown]>([['nothing', null], ['an empty object', {}], ['messages as text', { messages: 'x' }], ['a message without an ID', { messages: [{ threadId: 't' }] }], ['an empty next page', { messages: [], nextPageToken: '' }]])('does not finish a first scan on a listing that is %s', async (_n, bad) => {
    const s = setup(new FakeGmail(copy('m1'))); s.g.answer = (p, _q, j) => (p === 'messages' ? bad : j);
    expect(await s.run()).toMatchObject({ status: 'interrupted', reason: 'malformed' }); expect(s.store.cursor().historyId).toBeNull();
    s.g.answer = (_p, _q, j) => j; expect(await s.run()).toMatchObject({ status: 'done', added: 1 });
  });
  it('stops when the same page is handed out again as the next one', async () => {
    const s = setup(new FakeGmail(...[1, 2, 3].map(i => copy(`m${i}`, with_({ policy: `0012345${i}` })))));
    s.g.answer = (p, q, j) => (p === 'messages' && q.pageToken ? { ...(j as object), nextPageToken: q.pageToken } : j);
    expect(await s.run({ pageSize: 1 })).toMatchObject({ status: 'interrupted', reason: 'malformed' });
  });
  it('comes back to one unreadable message without losing it or blocking the rest', async () => {
    const s = setup(new FakeGmail(copy('m1'), copy('m2', with_({ policy: '00444444' }))));
    s.g.answer = (p, _q, j) => (p === 'messages/m1' ? { id: 'm1' } : j);
    expect(await s.run()).toMatchObject({ status: 'done', added: 1, deferred: 1 });
    expect(await s.run()).toMatchObject({ deferred: 1, added: 0 });
    s.g.answer = (_p, _q, j) => j; expect(await s.run()).toMatchObject({ deferred: 0, added: 1 });
  });
  it('comes back when a sender is approved later', async () => {
    const s = setup(new FakeGmail(copy('m1')), { sources: [SOURCES[1]] });
    expect(await s.run()).toMatchObject({ status: 'done', added: 0, deferred: 1 });
    const calls = s.g.log.length; await s.run(); expect(s.g.log.slice(calls).some(l => l.path === 'messages/m1')).toBe(false);
    s.deps.sources = SOURCES; expect(await s.run()).toMatchObject({ added: 1, deferred: 0 });
    expect(s.store.get('m1')).toMatchObject({ kind: 'deliveryCopy', holds: [] });
  });
  it('comes back when a sender\u2019s signing domain or role is corrected', async () => {
    const wrongDomain = [{ ...SOURCES[0], dkimDomains: ['old.example'] }, SOURCES[1]], wrongRole = [{ ...SOURCES[0], roles: [] }, SOURCES[1]];
    for (const [sources, hold] of [[wrongDomain, 'senderUnverified'], [wrongRole, 'wrongSource']] as const) {
      const s = setup(new FakeGmail(copy('m1')), { sources: [...sources] }); await s.run();
      expect(s.store.get('m1')!.holds).toEqual([hold]);
      s.deps.sources = SOURCES; await s.run();
      expect(s.store.get('m1'), hold).toMatchObject({ kind: 'deliveryCopy', holds: [] }); expect(s.store.rows.size).toBe(1);
    }
  });
  it('still holds a forgery however often the senders change', async () => {
    const s = setup(new FakeGmail(copy('m1', FORM, { auth: [authFor(ARC, { dmarc: 'fail' })] }))); await s.run();
    s.deps.sources = [...SOURCES, { ...SOURCES[0], id: 'x', address: 'x@arc.example' }]; await s.run();
    expect(s.store.get('m1')).toMatchObject({ holds: ['senderUnverified'] }); expect(s.g.bodiesRead()).toEqual([]);
  });
  it('does not forget a held sender when the run dies around saving it', async () => {
    for (let at = 1; at <= 4; at++) {
      const s = setup(new FakeGmail(copy('m1')), { sources: [{ ...SOURCES[0], dkimDomains: ['old.example'] }, SOURCES[1]] }); let n = 0;
      s.store.beforeWrite = () => { if (++n === at) throw new Error('gone'); };
      expect((await s.run()).status, `write ${at}`).toBe('interrupted');
      await s.run(); s.deps.sources = SOURCES; await s.run();
      expect(s.store.get('m1'), `write ${at}`).toMatchObject({ kind: 'deliveryCopy', holds: [] }); expect(s.store.rows.size).toBe(1);
    }
  });
  it('comes back when Dispatch records a send later', async () => {
    const s = setup(new FakeGmail(mail('sent-1', { from: 'agent.a@mail.example', auth: [], labels: [LABEL, 'SENT'], text: 'x' })));
    expect(await s.run()).toMatchObject({ added: 0, deferred: 1 });
    s.deps.sends = [{ attemptId: 'try-1', messageId: 'sent-1' }]; expect(await s.run()).toMatchObject({ added: 1, deferred: 0 });
    expect(s.store.get('sent-1')).toMatchObject({ kind: 'questionnaireAccepted', attemptId: 'try-1' });
  });
  it('matches a reply that arrived before its copy once the copy is found', () => {
    const r = read(reply('r', SAYS));
    expect(list([r], []).held).toMatchObject([{ match: { state: 'noMatch' } }]);
    expect(list([r, c1], []).submissions[0].replies).toHaveLength(1);
  });
});

describe('6 · the AIL subject', () => {
  const AIL = 'AIL::Submission of Delivery Requirements \u2013 Policy# 00123456';
  it('accepts it on the original and the reply, with leading zeros', () => {
    const c = read(copy('c', FORM, { subject: AIL })), r = read(reply('r', SAYS, FORM, { subject: `RE: ${AIL}` }));
    expect([c.holds, r.holds]).toEqual([[], []]); expect(matchReply(r, [c, r]).state).toBe('candidate');
    expect(read(copy('c', FORM, { subject: AIL.replace('00123456', '123456') })).holds).toEqual(['subjectPolicyDiffers']);
    expect(read(copy('c', FORM, { subject: AIL.replace('00123456', '00123457') })).holds).toEqual(['subjectPolicyDiffers']);
  });
  it('holds anything close to it', () => {
    for (const subject of [AIL.replace('AIL::', 'AIL:'), AIL.replace('AIL::', 'AIL:: '), AIL.replace('AIL::', 'ail::'), AIL.replace('AIL::', 'AIL::AIL::'), AIL.replace('AIL::', 'XAIL::'), `${AIL} urgent`, AIL.replace('::', '::RE: '), 'AIL::Delivery Requirements \u2013 Policy# 00123456'])
      expect(read(copy('c', FORM, { subject })).holds, subject).toEqual(['subjectPolicyMissing']);
    for (const p of ['Fwd: ', 'FW: ', 'RE: Fwd: ']) expect(read(copy('c', FORM, { subject: p + AIL })), p).toMatchObject({ kind: 'forwarded', holds: ['forwarded'], fields: null });
  });
  it('is only for delivery subjects', () => {
    expect(read(mail('r', { subject: 'AIL::Reopen Request - 00123456', text: 'Reopen Request\n\nPolicy Number: 00123456\nAgent Number: 0A417\nInsured: Testa Sample' })).holds).toEqual(['subjectPolicyMissing']);
  });
  it('proves nothing about the sender', async () => {
    const s = setup(new FakeGmail(copy('m1', FORM, { subject: AIL, from: 'x@evil.example' }), copy('m2', FORM, { subject: AIL, auth: [authFor(ARC, { dmarc: 'fail' })] }))); await s.run();
    expect(s.g.bodiesRead()).toEqual([]); expect(s.store.all().map(r => r.holds)).toEqual([['senderUnverified']]);
  });
});
