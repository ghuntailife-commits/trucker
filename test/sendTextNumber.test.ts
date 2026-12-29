// What really reaches a carrier (George, 2026-12-29), including Codex's two cases on #86. Nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Row } from './fakeKv';

const TW = '+13295550100', TX = '+18045550200', THEM = '+18045550999', PIC = 'data:image/png;base64,iVBORw0KGgo=';
const h = vi.hoisted(() => ({ db: null as unknown, textCarrier: 'twilio' }));
vi.mock('../src/live/server', () => ({ adminDb: () => h.db,
  teamSettings: async () => ({ textCarrier: h.textCarrier, twilioNumbers: '+13295550100', agents: [{ id: 'ivan', twilioText: true, twilioMms: true }] }) }));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
import { fakeDb, store } from './fakeKv';
import { sendText } from '../src/twilio/sendText';

let st = store(), out: string[] = [], status: string | null = 'ASSIGNED', n = 0;
beforeEach(() => {
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 29) + ++n * 3_600_000 });   // past the remembered campaign answers
  st = store(); h.db = fakeDb(st); h.textCarrier = 'twilio'; out = []; status = 'ASSIGNED';
  st.kv.push({ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: [TX], msgProfileId: 'mp' } });
  vi.stubGlobal('fetch', async (u: string, i?: { body?: string }) => {
    if (u.endsWith('/Messages.json')) { out.push(`twilio ${new URLSearchParams(i?.body).get('From')}`); return Response.json({ sid: 'SM1' }); }
    if (u.endsWith('/v2/messages')) { out.push(`telnyx ${JSON.parse(i!.body!).from}`); return Response.json({ data: { id: 'tx1' } }); }
    if (u.includes('/10dlc/')) return status ? Response.json({ campaignId: 'c', phoneNumber: TX, createdAt: '', updatedAt: '', assignmentStatus: status }) : Response.json({}, { status: 500 });
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: [{ phone_number: TW }] });
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});
const add = (type: string, payload: Row, at = '2026-12-20T10:00:00Z') => st.events.push({ type, phone: THEM, at, payload });
const called = (from: string) => add('call.dialed', { from });
const got = (text: string, to: string, at?: string) => add('message.received', { data: { object: { text, to } } }, at);
const send = (o: Partial<Parameters<typeof sendText>[0]> = {}) => sendText({ agentId: 'ivan', base: 'https://x', to: THEM, content: 'Hi', ...o });
const kinds: [string, Partial<Parameters<typeof sendText>[0]>][] = [['typed', {}], ['a reminder', { via: 'reminder', key: 'r1' }], ['a picture', { media: PIC }], ['the connector', { via: 'claude', key: 'k1' }]];

describe('Codex\'s cases', () => {
  it('history can\'t be read for a reminder: held, no carrier asked, and it goes on the next run', async () => {
    called(TW); st.down = 'quo_events';
    expect(await send({ via: 'reminder', key: 'r1' })).toMatchObject({ status: 503, held: true }); expect(out).toEqual([]);
    st.down = ''; expect(await send({ via: 'reminder', key: 'r1' })).toMatchObject({ ok: true }); expect(out).toEqual([`twilio ${TW}`]);
  });
  it('an old STOP on the same carrier: refused, no carrier asked', async () => {
    called(TW); got('STOP', TW, '2026-01-01T10:00:00Z'); got('hello', TW);
    expect(await send()).toMatchObject({ status: 403, refused: 'stop' }); expect(out).toEqual([]);
  });
});
describe.each([['twilio', TW, TX], ['telnyx', TX, TW]])('a contact whose number is on %s', (c, mine, otherNo) => {
  beforeEach(() => called(mine));
  it.each(kinds)('%s goes from it, whatever Settings says', async (_n, o) => {
    for (const t of ['twilio', 'telnyx']) { h.textCarrier = t; st.kv = st.kv.filter(r => r.key !== 'dispatch-text-once'); h.db = fakeDb(st); expect(await send(o)).toMatchObject({ ok: true, from: mine }); }
    expect(out).toEqual([`${c} ${mine}`, `${c} ${mine}`]);
  });
  it.each([...kinds, ['an asked-for sender', { fromWanted: mine }] as (typeof kinds)[number]])('%s: STOP to either number, Do Not Call, or a check that fails sends nothing', async (_n, o) => {
    for (const to of [mine, otherNo]) { got('STOP', to); expect(await send(o)).toMatchObject({ refused: 'stop' }); st.events.pop(); }
    st.kv.push({ key: 'dispatch-library-dnc', part: '8045550999', value: {} }); expect(await send(o)).toMatchObject({ refused: 'blocked' });
    st.kv = st.kv.filter(r => r.key !== 'dispatch-library-dnc'); h.db = fakeDb(st); expect(await send(o)).toMatchObject({ held: true });
    st.down = 'kv'; expect(await send(o)).toMatchObject({ held: true }); expect(out).toEqual([]);
  });
  it('asked to send from the other number: refused', async () => { expect(await send({ fromWanted: otherNo })).toMatchObject({ status: 409 }); expect(out).toEqual([]); });
});
it('a Telnyx number that isn\'t approved, or can\'t be checked, holds the text instead of using Twilio', async () => {
  called(TX);
  for (const [i, s] of ['PENDING_ASSIGNMENT', null].entries()) { vi.setSystemTime(Date.now() + 3_600_000 * (i + 1)); status = s; for (const o of [{}, { fromWanted: TX }, { via: 'reminder', key: 'r' }]) expect(await send(o)).toMatchObject({ held: true }); }
  expect(out).toEqual([]);
});
it('two different first texts at once leave from one number', async () => { await Promise.all([send(), send({ content: 'Hello' })]); expect(new Set(out).size).toBe(1); expect(out).toHaveLength(2); });
