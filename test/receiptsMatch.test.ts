// Reading ARC copies and Policy Issue replies, matching the ten fields, and the private review list (T-030). Fictional data only.
import { describe, expect, it } from 'vitest';
import { fingerprinter } from '../src/production/receipts/access';
import { htmlToLines, readBody } from '../src/production/receipts/body';
import { findForms } from '../src/production/receipts/form';
import { matchReply, verifyCase, type CaseProof } from '../src/production/receipts/match';
import { facetsOf, readMessage } from '../src/production/receipts/read';
import { reviewList } from '../src/production/receipts/review';
import { FIELDS, refOf, type ReceiptRecord } from '../src/production/receipts/types';
import { ARC, b64, copy, DAY, FORM, formHtml, formText, mail, NOW, part, PI, quoteText, reply, SECRET, SOURCES, TITLE, viewer, WHO, type FormValues, type Mail } from './fixtures/receipts/mail';

const fp = fingerprinter(SECRET, WHO.agentId);
const KEYS = viewer().grantKeys;
const read = (m: Mail, mailboxId = WHO.mailboxId): ReceiptRecord => {
  const from = m.payload.headers!.find(h => h.name === 'From')!.value;
  return readMessage({ id: m.id, at: m.at, labelIds: m.labelIds, payload: m.payload }, SOURCES[from.includes(PI) ? 1 : 0], { ...WHO, mailboxId, grantKey: KEYS[mailboxId === 'box-1' ? 0 : 1] }, ['0A417'], fp)!;
};
const holds = (m: Mail) => read(m).holds;
const with_ = (o: Partial<FormValues>): FormValues => ({ ...FORM, ...o });
const SAYS = 'COD received. The signed amendment is still required.';

describe('telling the messages apart', () => {
  it('delivery copy, reply, automatic reply, reopen request and forward', () => {
    expect(read(copy('a'))).toMatchObject({ kind: 'deliveryCopy', holds: [], facets: null });
    expect(read(copy('a', FORM, { headers: [{ name: 'Auto-Submitted', value: 'auto-generated' }] })).kind).toBe('deliveryCopy');
    expect(read(reply('b', SAYS))).toMatchObject({ kind: 'policyIssueReply', holds: [], facets: { cod: 'received', amendment: 'outstanding' } });
    expect(read(reply('c', 'COD received.', FORM, { headers: [{ name: 'Auto-Submitted', value: 'auto-replied' }] }))).toMatchObject({ kind: 'acknowledgment', facets: null });
    expect(read(reply('d', 'This is an automated message. We received your email.'))).toMatchObject({ kind: 'acknowledgment', facets: null });
    expect(read(mail('e', { subject: 'Reopen Request - 00123456', text: 'Reopen Request\n\nPolicy Number: 00123456\nAgent Number: 0A417\nInsured: Testa Sample' }))).toMatchObject({ kind: 'reopenRequest', holds: [] });
    expect(read(reply('f', '---------- Forwarded message ---------'))).toMatchObject({ kind: 'forwarded', holds: ['forwarded'], fields: null });
    expect(read(copy('g', FORM, { subject: `Fwd: ${TITLE} - 00123456` }))).toMatchObject({ kind: 'forwarded', fields: null });
    expect(read(mail('h', { from: PI, text: 'COD received for policy 00123456.' }))).toMatchObject({ kind: 'unknown', holds: ['noForm'] });
  });
  it('a word in a note does not make it a reopen request', () => {
    expect(read(copy('a', FORM, { text: `${formText()}\nNotes: this is not a Reopen Request`, html: null })).kind).toBe('deliveryCopy');
  });
  it('reads the new text only, never the quoted history', () => {
    const old = `On Mon, Dec 21, 2026 at 9:00 AM Policy Issue <${PI}> wrote:\n${quoteText(`COD not received.\n\n${formText()}`)}`;
    expect(read(mail('a', { from: PI, subject: `RE: ${TITLE} - 00123456`, text: `COD received.\n\n${old}` })).facets).toMatchObject({ cod: 'received', amendment: 'notMentioned' });
    // Outlook marks history with a header block instead of indenting it.
    const outlook = `COD received.\n\nFrom: ARC Forms\nSent: Friday, December 18, 2026 3:00 PM\nTo: Policy Issue\nSubject: ${TITLE}\n\n${formText()}`;
    expect(read(mail('b', { from: PI, subject: `RE: ${TITLE} - 00123456`, text: outlook }))).toMatchObject({ kind: 'policyIssueReply', holds: [], facets: { cod: 'received' } });
    expect(holds(reply('c', ''))).toContain('noCurrentText');
  });
});

describe('reading the form safely', () => {
  const problem = (v: Partial<FormValues>, o = {}) => read(copy('x', v, o));
  it('keeps numbers as text, with their leading zeros', () => {
    const f = findForms([{ text: TITLE, quoted: false }, ...formText().split('\n').slice(1).map(text => ({ text, quoted: false }))])[0].fields!;
    expect(f).toMatchObject({ policyNumber: { value: '00123456' }, agentNumber: { value: '0A417' }, callTime: { value: '14:05' }, callDate: { value: '2026-12-18' }, codAmount: { value: '$1,084.20' }, requestType: { value: 'codAndAmendment' } });
    expect(Object.keys(f).sort()).toEqual([...FIELDS].sort());
  });
  it('holds a missing, repeated or unreadable value for every one of the ten fields', () => {
    for (const k of Object.keys(FORM) as (keyof FormValues)[]) {
      const { [k]: _gone, ...rest } = FORM;
      expect(problem(rest).holds, k).toContain('missingField');
      expect(problem({ ...FORM, [k]: '' }).holds, k).toContain('missingField');
      expect(problem({ ...FORM, [k]: '??' }, { subject: `${TITLE} - 00123456` }).holds, k).toContain('unreadableField');
      const line = formText().split('\n').find(l => l.endsWith(`: ${FORM[k]}`))!;
      expect(holds(copy('x', FORM, { text: `${formText()}\n${line}`, html: null })), k).toContain('repeatedField');
    }
    for (const v of [{ date: '02/30/2026' }, { time: '2:05' }, { time: '25:00' }, { cod: 'about 100' }, { type: 'COD or amendment' }, { insured: 'Testa \u202eelpmaS' }, { type: 'COD Only', cod: 'N/A' }]) expect(problem(with_(v)).holds, JSON.stringify(v)).toContain('unreadableField');
    expect(problem(with_({ type: 'Signed Amendment Only', cod: 'N/A' })).holds).toEqual([]);
  });
  it('needs the subject and the form to name the same policy', () => {
    expect(holds(copy('a', FORM, { subject: `${TITLE} - 123456` }))).toContain('subjectPolicyDiffers');
    expect(holds(copy('a', FORM, { subject: TITLE }))).toContain('subjectPolicyMissing');
    expect(holds(copy('a', FORM, { subject: `=?UTF-8?B?${Buffer.from(`${TITLE} - 00123456`).toString('base64')}?=` }))).toEqual([]);
  });
  it('holds when the plain and HTML versions tell different stories, but accepts a plain version that lost the table', () => {
    expect(holds(copy('a', FORM, { text: formText(with_({ cod: '$9.00' })) }))).toContain('partsDisagree');
    expect(holds(copy('a', FORM, { html: '<p>Hello</p>' }))).toContain('partsDisagree');
    expect(holds(copy('a', FORM, { text: 'Open this email in a browser.' }))).toEqual([]);
    expect(holds(copy('a', FORM, { text: formText().replace(/: /g, ':\n') }))).toEqual([]);
  });
  it('holds two different forms in one email, and accepts one form quoted twice', () => {
    const two = (b: string) => mail('a', { from: PI, subject: `RE: ${TITLE} - 00123456`, text: `COD received.\n\n${quoteText(formText())}\n${quoteText(b)}` });
    expect(holds(two(formText(with_({ time: '4:00 PM' }))))).toContain('multipleForms');
    expect(holds(two(formText()))).toEqual([]);
  });
  it('drops scripts, styles, comments, hidden text and links, and opens no file', () => {
    const text = (h: string) => htmlToLines(h)!.map(l => l.text).filter(Boolean);
    expect(text('<style>Policy Number: 9</style><script>if (a<b) "Policy Number: 9"</script><!-- Policy Number: 9 --><p>ok</p>')).toEqual(['ok']);
    for (const h of ['<div style="display:none">x</div>', "<span style='color:red;font-size:0px'>x</span>", '<p hidden>x</p>', '<div style="mso-hide:all">x<div>y</div>z</div>', '<div style="opacity:0">x</div>', '<div style="visibility: hidden">x</div>']) expect(text(`${h}<p>ok</p>`), h).toEqual(['ok']);
    expect(text('<a href="https://evil.example/?p=1" title="a > b">Open</a><img src="https://evil.example/pixel" alt="t">')).toEqual(['Open']);
    expect(text('<p data-hidden="1" class="hidden-x">A&amp;B &#48;&#x31; &lt;b&gt;</p>')).toEqual(['A&B 01 <b>']);
    const attached = part('text/plain', formText()); attached.filename = 'form.txt';
    expect(holds(mail('a', { text: 'See attached.', extraParts: [attached] }))).toEqual(['noForm']);
  });
  it('reads layout tables, nested tables and unclosed cells', () => {
    const wrap = `<table><tr><td>${formHtml()}</td></tr></table>`, loose = formHtml().replace(/<\/t[dr]>/g, '');
    for (const html of [wrap, loose]) expect(holds(mail('a', { html })), html.slice(0, 30)).toEqual([]);
  });
  it('holds what it cannot decode, and stays quick on hostile input', () => {
    const bad = (body: object, type = 'text/plain; charset=utf-8') => readBody({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: type }], body });
    expect(bad({ data: Buffer.from([0xff, 0xfe, 0xc0]).toString('base64url') })).toEqual({ ok: false, reason: 'unreadableBody' });
    expect(bad({ data: b64('hi') }, 'text/plain; charset=x-odd')).toEqual({ ok: false, reason: 'unreadableBody' });
    expect(bad({ data: '***' })).toEqual({ ok: false, reason: 'unreadableBody' });
    expect(bad({ data: b64('x'.repeat(600_000)) })).toEqual({ ok: false, reason: 'bodyTooLarge' });
    let deep = part('text/plain', 'x'); for (let i = 0; i < 20; i++) deep = { mimeType: 'multipart/mixed', parts: [deep] };
    expect(readBody(deep)).toEqual({ ok: false, reason: 'bodyTooLarge' });
    const t = Date.now(), fill = (s: string) => s.repeat(Math.floor(400_000 / s.length));
    for (const h of ['<table><tr><td>', '<', '<script>', '<!--', '<p ', '&#1', '<blockquote>', `<h2>${TITLE}</h2>`, '<div hidden>', ' ', '<a b="']) read(mail('a', { html: fill(h) }));
    for (const p of [`${TITLE}\n`, 'On a wrote:\n', 'From: a\n', 'COD sent ', '> ', '- ', ' \t']) read(mail('a', { text: fill(p) }));
    expect(Date.now() - t).toBeLessThan(8000);
  });
});

describe('what a reply says about each requirement', () => {
  it.each([
    ['COD received. The signed amendment is still required.', 'received', 'outstanding'],
    ['C.O.D. received, but we still need the signed amendment.', 'received', 'outstanding'],
    ['COD received and amendment still required', 'received', 'outstanding'],
    ['The COD and signed amendment have been received.', 'received', 'received'],
    ['We have not received the COD.', 'outstanding', 'notMentioned'],
    ['The amendment hasn\u2019t been received. COD received.', 'received', 'outstanding'],
    ['The amendment is no longer required.', 'notMentioned', 'notRequired'],
    ['Once the COD is received we will continue.', 'unclear', 'notMentioned'],
    ['Was the COD received?', 'unclear', 'notMentioned'],
    ['COD received. COD is still required.', 'conflicting', 'notMentioned'],
    ['Please see below.', 'notMentioned', 'notMentioned'],
    ['The signed amendment you\nsent was received.', 'notMentioned', 'received'],
  ])('%s', (says, cod, amendment) => expect(facetsOf(says.split('\n'))).toMatchObject({ cod, amendment }));
  it('tells routing, document requests and processing apart, and ignores the conditional ones', () => {
    expect(facetsOf(['This was routed to underwriting for review.']).signals).toEqual(['routedForReview']);
    expect(facetsOf(['Please send the signed form.']).signals).toEqual(['documentsRequested']);
    expect(facetsOf(['Your request has been processed.']).signals).toEqual(['processingConfirmed']);
    expect(facetsOf(['Your request has not been processed.', 'If it has been processed, call us.']).signals).toEqual([]);
  });
});

describe('matching a reply to a submission', () => {
  const state = (r: Mail, ...copies: Mail[]) => { const all = copies.map(c => read(c)), x = read(r); return matchReply(x, [...all, x]); };
  it('links on all ten fields, whatever the thread, message references or arrival order', () => {
    const c = copy('c'), r = reply('r', SAYS, FORM, { headers: [{ name: 'In-Reply-To', value: '<unrelated@elsewhere.example>' }, { name: 'References', value: '<nothing@elsewhere.example>' }] });
    expect(state(r, c, copy('d', with_({ policy: '00999999' })))).toMatchObject({ state: 'candidate', copy: refOf(read(c)) });
    expect(state(r, copy('d', with_({ policy: '00999999' })), c)).toMatchObject({ state: 'candidate', copy: refOf(read(c)) });
  });
  it('does not link when any one of the ten differs', () => {
    const other: FormValues = { policy: '123456', agent: '0A417', insured: 'Testo Sample', type: 'COD Only', date: '12/19/2026', time: '2:06 PM', cod: '$1,084.21', recode: 'Yes', advance: 'No', billing: 'Yes' };
    for (const k of (Object.keys(other) as (keyof FormValues)[]).filter(x => x !== 'agent')) expect(state(reply('r', SAYS), copy('c', with_({ [k]: other[k] }))).state, k).toBe('noMatch');
    const c = read(copy('c')), r = read(reply('r', SAYS));
    expect(matchReply(r, [{ ...c, fields: { ...c.fields!, agentNumber: { fp: 'other' } } }, r])).toMatchObject({ state: 'noMatch', differs: ['agentNumber'] });
    // As printed: a different way of writing the amount is a difference.
    expect(state(reply('r', SAYS), copy('c', with_({ cod: '$1084.20' })))).toMatchObject({ state: 'noMatch', differs: ['codAmount'] });
  });
  it('tells same-day repeats apart by call time, and holds identical ones', () => {
    const again = with_({ time: '4:40 PM' });
    expect(state(reply('r', SAYS, again), copy('c1'), copy('c2', again)).copy).toBe(refOf(read(copy('c2'))));
    const twins = state(reply('r', SAYS), copy('c1'), copy('c2', FORM, { at: NOW - 2.5 * DAY }));
    expect(twins).toMatchObject({ state: 'ambiguous', copy: null }); expect(twins.fits).toHaveLength(2);
  });
  it('holds a copy that might be the one, came later, or cannot be trusted', () => {
    const blank = with_({ time: '' });
    expect(state(reply('r', SAYS), copy('c', blank)).state).toBe('incomplete');
    expect(state(reply('r', SAYS), copy('c'), copy('d', blank)).state).toBe('ambiguous');
    expect(state(reply('r', SAYS, blank), copy('c')).state).toBe('incomplete');
    expect(state(reply('r', SAYS), copy('c', FORM, { at: NOW })).state).toBe('copyAfterReply');
    expect(state(reply('r', SAYS), copy('c', FORM, { subject: TITLE })).state).toBe('held');
    expect(state(reply('r', SAYS, FORM, { subject: 'RE: question' }), copy('c')).state).toBe('held');
    expect(state(reply('r', SAYS)).state).toBe('noMatch');
  });
  it('counts one email in two mailboxes once, and holds it if the two differ', () => {
    const one = read(copy('c1', FORM, { messageId: '<same@arc.example>' })), two = read(copy('c2', FORM, { messageId: '<same@arc.example>' }), 'box-2'), r = read(reply('r', SAYS));
    expect(matchReply(r, [one, two, r])).toMatchObject({ state: 'candidate', copy: refOf(one) });
    const changed = read(copy('c2', with_({ time: '' }), { messageId: '<same@arc.example>' }), 'box-2');
    expect(matchReply(r, [one, changed, r]).state).toBe('conflict');
    expect(matchReply(r, [one, { ...two, mailboxId: 'box-1', grantKey: KEYS[0] }, r]).state).toBe('ambiguous');
    expect(matchReply(r, [{ ...one, agentId: 'agent-b' }, r]).state).toBe('noMatch');
  });
});

const copyRec = read(copy('c')), REF = refOf(copyRec);
const base = { copy: REF, source: 'impact' as const, evidenceRef: 'impact:row-7', by: 'agent-a', at: NOW, policyNumber: '00123456' };
const PROOFS: [CaseProof, CaseProof, CaseProof] = [
  { ...base, about: 'insured', insured: 'TESTA  SAMPLE', insuredId: 'ins-1' },
  { ...base, about: 'writer', agentNumber: '0a417', writerId: 'w-1' },
  { ...base, about: 'mod', modId: 'MOD-1', revision: 2, attemptId: 'try-1', insuredId: 'ins-1', writerId: 'w-1', completeBy: '2026-12-26' },
];

describe('proving the case', () => {
  const link = (p: CaseProof[]) => { const l = verifyCase(copyRec, [REF], p, fp); return l.verified ? ['ok'] : l.problems; };
  const [ins, wri, mod] = PROOFS;
  it('needs the insured, the writer and the MOD, each on its own', () => {
    expect(link(PROOFS)).toEqual(['ok']);
    expect(link([])).toEqual(['insuredMissing', 'writerMissing', 'modMissing']);
    expect(link([wri, mod])).toContain('insuredMissing'); expect(link([ins, mod])).toContain('writerMissing'); expect(link([ins, wri])).toEqual(['modMissing']);
  });
  it('refuses the wrong person, writer, policy, MOD, attempt or kind of proof', () => {
    expect(link([{ ...ins, insured: 'Testo Sample' } as CaseProof, wri, mod])).toContain('insuredDiffers');
    expect(link([ins, { ...wri, agentNumber: 'A417' } as CaseProof, mod])).toContain('writerDiffers');
    expect(link([ins, wri, { ...mod, policyNumber: '123456' }])).toContain('policyDiffers');
    expect(link([ins, wri, { ...mod, insuredId: 'ins-2' } as CaseProof])).toContain('modDiffers');
    expect(link([ins, wri, { ...mod, writerId: 'w-2' } as CaseProof])).toContain('modDiffers');
    expect(link([ins, wri, mod, { ...mod, modId: 'MOD-2' } as CaseProof])).toContain('conflictingProof');
    expect(link([ins, wri, mod, { ...mod, copy: refOf({ ...copyRec, messageId: 'another' }) }])).toContain('conflictingProof');
    expect(link([ins, wri, mod, { ...mod, at: NOW + 1, evidenceRef: 'impact:again' }])).toEqual(['ok']);
    for (const o of [{ source: 'email' }, { evidenceRef: ' ' }, { by: '' }, { revision: 0 }, { attemptId: '' }]) expect(link([ins, wri, { ...mod, ...o } as CaseProof]), JSON.stringify(o)).toContain('incompleteProof');
    expect(link(PROOFS.map(p => ({ ...p, copy: 'another' })))).toContain('modMissing');
  });
});

describe('the private review list', () => {
  const list = (records: ReceiptRecord[], proofs: CaseProof[] = PROOFS, today = '2026-12-24') => reviewList(viewer(), records, proofs, today, fp);
  const r1 = read(reply('r1', SAYS)), r2 = read(reply('r2', 'The signed amendment was received.', FORM, { at: NOW - DAY }));
  it('shows a COD as received while the amendment is still open', () => {
    const [s] = list([copyRec, r1], PROOFS, '2026-12-01').submissions;
    expect(s).toMatchObject({ cod: 'received', amendment: 'outstanding', status: 'needsReview', due: 'later', link: { verified: true, modId: 'MOD-1', attemptId: 'try-1' } });
  });
  it('keeps every reply, ignores repeats, and gives the same answer in any order', () => {
    const want = list([copyRec, r1, r2]);
    expect(want.submissions[0].replies.map(r => r.cod + '/' + r.amendment)).toEqual(['received/outstanding', 'notMentioned/received']);
    expect(want.submissions[0]).toMatchObject({ cod: 'received', amendment: 'received' });
    for (const order of [[r2, r1, copyRec], [r1, copyRec, r2, r1], [r2, copyRec, copyRec, r1]]) expect(list(order)).toEqual(want);
    const back = read(reply('r3', 'The COD was not received.', FORM, { at: NOW }));
    expect(list([copyRec, r1, back]).submissions[0].cod).toBe('conflicting');
  });
  it('never clears anything, and stays unproved without the three checks', () => {
    const done = read(reply('r4', 'COD received. The signed amendment was received. Your request has been processed.'));
    expect(list([copyRec, done], []).submissions[0]).toMatchObject({ status: 'needsProof', link: { verified: false }, completeBy: null, due: 'none' });
    expect(list([copyRec, done], PROOFS, '2026-12-01').submissions[0].status).toBe('waitingForCarrier');
    const words = JSON.stringify(list([copyRec, done])).toLowerCase();
    for (const w of ['clear', 'retry', 'resend', 'credit', 'payment', 'closed']) expect(words, w).not.toContain(w);
  });
  it('points out a Complete By date taken from the proved MOD', () => {
    expect(list([copyRec, r1], PROOFS, '2026-12-22').submissions[0]).toMatchObject({ due: 'later' });
    expect(list([copyRec], PROOFS, '2026-12-24').submissions[0]).toMatchObject({ due: 'soon', completeBy: '2026-12-26', status: 'needsReview' });
    expect(list([copyRec], PROOFS, '2026-12-27').submissions[0].due).toBe('overdue');
  });
  it('separates automatic replies, reopen requests, questionnaires and held mail, for this agent only', () => {
    const ack = read(reply('ack', 'This is an automated message. COD received.')), bare = read(mail('ack2', { from: PI, text: 'This is an automated message.' }));
    const reopen = read(mail('open', { subject: 'Reopen Request - 00123456', text: 'Reopen Request\n\nPolicy Number: 00123456\nAgent Number: 0A417\nInsured: Testa Sample' })), twin = read(reply('odd', SAYS, with_({ cod: '$5.00' })));
    const sent: ReceiptRecord = { ...copyRec, messageId: 'q', kind: 'questionnaireAccepted', attemptId: 'q-1', fields: null, mailFp: null };
    const l = list([copyRec, ack, bare, reopen, twin, sent, { ...r1, agentId: 'agent-b' }]);
    expect(l.submissions).toHaveLength(1);
    expect(l.submissions[0]).toMatchObject({ cod: 'notMentioned', replies: [{ kind: 'acknowledgment' }] });
    expect([l.notices.length, l.reopenRequests.length, l.questionnaires.length]).toEqual([1, 0, 1]);
    expect(l.held).toMatchObject([{ kind: 'reopenRequest', holds: ['caseUnproven'] }, { kind: 'policyIssueReply', match: { state: 'noMatch', differs: ['codAmount'] } }]);
    expect(reviewList(viewer('agent-b'), [copyRec], PROOFS, '2026-12-24', fp).submissions).toEqual([]);
  });
  it('two submissions on one policy stay separate', () => {
    const second = with_({ date: '12/21/2026' }), l = list([copyRec, read(copy('c2', second)), r1, read(reply('r5', 'COD not received.', second))]);
    expect(l.submissions.map(s => s.cod)).toEqual(['received', 'outstanding']);
    expect(l.submissions.map(s => s.link.verified)).toEqual([true, false]);
  });
  it('the sender address used in the fixtures is only a fictional one', () => { expect(ARC.endsWith('.example') && PI.endsWith('.example')).toBe(true); });
});
