// Promises AIL's guides don't support: caught wherever the words come from. Made-up clients only; nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimWarnings, unreviewed } from '../src/email/claims';
import { buildFollowUp, type FollowUp, type Signature } from '../src/email/followUp';
import { WORDS } from '../src/email/words';

vi.mock('../src/live/server', () => ({
  adminDb: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { refresh_token: 'fake', email: 'agent@example.com' } }) }) }) }) }),
  whoIsCalling: async () => ({ agentId: 'sample' }),
}));
vi.mock('../src/calendar/google', () => ({ accessToken: async () => 'fake' }));
import { POST } from '../app/api/email/send/route';

const sig: Signature = { name: 'Pat Sample', title: 'Benefits Representative', phone: '555-555-0100', email: 'pat@example.com', npn: '123', site: 'ailife.com', photo: '' };
const meeting: FollowUp = { kind: 'meeting', first: 'Jordan', to: 'jordan@example.com', opening: 'It was great speaking with you this evening.', foc: true, termWhole: true, tiers: [], nextStep: '', signoff: '' };
const sale: FollowUp = { kind: 'sale', first: 'Jordan', to: 'jordan@example.com', when: 'today', opening: '', coverage: ['$25,000 guaranteed whole life coverage'], monthly: 61.94, draftDay: '12', startMonth: 'January', trial: false,
  add: { amount: 4000, group: 'Local 100', cert: 'blank' }, childKit: true, willKit: true };
const standard: FollowUp[] = [meeting, sale, { ...sale, trial: true, add: { amount: 4000, group: '', cert: 'later' } },
  { ...sale, spouse: { first: 'Sam', coverage: ['$15,000 guaranteed whole life coverage'], monthly: 45, trial: true } },
  { kind: 'nosale', first: 'Jordan', to: 'jordan@example.com', when: 'today', amount: 4000, group: '', cert: 'blank', childKit: true },
  { kind: 'intro', first: 'Jordan', to: 'jordan@example.com', cc: '', audience: 'union', group: 'Local 100', when: 'on Thursday at 6pm', guests: true, letter: false, signoff: '' }];

describe('claimWarnings', () => {
  it('no standard wording, and no standard email, trips it', () => {
    for (const w of WORDS) expect([w.key, claimWarnings(w.def)]).toEqual([w.key, []]);
    for (const e of standard) { const b = buildFollowUp(e, sig, 0); expect(claimWarnings(`${b.subject}\n${b.text}`)).toEqual([]); }
  });
  it.each([
    // the wording Dispatch had before
    '**24–72 Hour Guaranteed Payout:** Our Freedom of Choice Certificate guarantees a payout within 24 to 72 hours, so immediate final expenses are covered without delay.',
    'Pays out to your beneficiary within 24–48 hours after you pass to help cover funeral and final expenses.',
    'Any amount remaining after final expenses is paid out to your family tax-free, typically within 1-3 business days.',
    'Standard life insurance policies often take 3 to 6 months to pay out due to administrative processes.',
    'Beneficiaries present this certificate directly to the funeral director without revealing the full policy amount.',
    '**Guaranteed payout:** whole life is 100% guaranteed to pay out no matter how, when, or where you pass away.',
    'Statistics show term insurance pays out only about **1% of the time**, because most people outlive the policy term.',
    'Term coverage expires, and only about 1% of term policies ever pay out.',
    // reworded by hand or by Claude
    'Your family gets the money in two days.', 'The claim is paid the next day.', 'Your beneficiary is paid right away.', 'It is a fast payout for your family.',
    'We guarantee you will be paid.', 'Only one percent of term policies pay.', 'The death benefit is not taxable.', 'It works at any funeral home.',
    'Your family will not have to wait, they are paid fast.',
  ])('flags: %s', s => expect(claimWarnings(s)).toHaveLength(1));
  it.each([
    'It does not guarantee payment and it does not make the claim pay faster.', 'The form is not a guarantee of payment.', "It doesn't mean a faster payout for your family.",
    'Your first premium will draft within the next 1-5 business days, and after that it will be drafted on the 12th.',
    'I will call you in two days to go over any questions.', 'Call me right away if anything changes.', 'You can save 10–85% on prescriptions.', '$25,000 guaranteed whole life coverage',
    'All of these policies are 100% member-owned.', 'Your family is lucky to have you, and I was quick to notice.',
  ])('leaves alone: %s', s => expect(claimWarnings(s)).toEqual([]));
  it('a review covers only the exact sentences seen', () => {
    const w = claimWarnings('Paid in 24 hours to your family. It works at any funeral home.');
    expect(unreviewed(w, [w[0].quote])).toEqual([w[1]]);
    expect(unreviewed(w, w.map(x => x.quote))).toEqual([]);
    expect(unreviewed(w, true)).toEqual(w); expect(unreviewed(w, undefined)).toEqual(w);
  });
});

describe('sending', () => {
  const gmail = vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify({ id: 'fake' }), { status: 200 }));
  beforeEach(() => { gmail.mockClear(); vi.stubGlobal('fetch', gmail); });
  const post = async (o: object) => { const r = await POST(new Request('https://example.com', { method: 'POST', body: JSON.stringify({ signature: sig, email: meeting, ...o }) })); return { status: r.status, j: await r.json() as { review?: { quote: string }[] } }; };

  it('the standard email goes straight out', async () => {
    expect((await post({})).status).toBe(200); expect(gmail).toHaveBeenCalledTimes(1);
  });
  const old = 'Paid out: your family has it within 24 to 72 hours.';
  it.each([
    ["an agent's saved wording", { email: { ...meeting, words: { 'meeting.focList': `My own point stays.\n${old}` } } }],
    ['an opening Claude wrote', { email: { ...meeting, opening: `It was great meeting you. ${old}` } }],
    ['an edit typed into the preview', { html: `<div>Hi Jordan,</div><p>Paid out: your family has it <b>within&nbsp;24</b> to 72 hours.</p>` }],
    ['a saved subject', { email: { ...meeting, words: { 'meeting.subject': old } } }],
  ])('%s is held for review, then goes out once reviewed', async (_n, o) => {
    const held = await post(o);
    expect(held.status).toBe(409); expect(held.j.review!.map(w => w.quote)).toEqual([old]); expect(gmail).not.toHaveBeenCalled();
    expect((await post({ ...o, reviewed: ['something else'] })).status).toBe(409); expect(gmail).not.toHaveBeenCalled();
    expect((await post({ ...o, reviewed: [old] })).status).toBe(200); expect(gmail).toHaveBeenCalledTimes(1);
  });
  it('unrelated custom wording is not held', async () => {
    expect((await post({ email: { ...meeting, words: { 'meeting.owned': 'You own it. Call me any time.' } } })).status).toBe(200);
  });
  it('a test to the agent is not held', async () => {
    expect((await post({ test: true, email: { ...meeting, opening: `It was great meeting you. ${old}` } })).status).toBe(200);
  });
});
