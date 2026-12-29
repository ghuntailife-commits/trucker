// Codex S1 and S2 on #86, end to end: the real webhooks, then the real send from the contact's own number on each carrier.
// Fictional numbers, a stand-in database and carriers. Nothing is sent. The STOP rules themselves: test/textConsent.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200', '+19195550201'], THEM = '+18045550999';
const h = vi.hoisted(() => ({ db: null as unknown, out: 'twilio', sent: '' }));
vi.mock('../src/live/server', () => ({ adminDb: () => h.db,
  teamSettings: async () => ({ textCarrier: h.out, twilioNumbers: '+13295550100, +18045550101', agents: [{ id: 'ann', twilio: true, twilioText: true, active: true }] }) }));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));
import { fakeDb, store } from './fakeKv';
import { sendText } from '../src/twilio/sendText';
import { POST as twilioIn } from '../app/api/twilio/sms-in/route';
import { POST as telnyxIn } from '../app/api/telnyx/events/route';

let st = store(), out: string[] = [], n = 0;
const at = (m: number, s = 0) => new Date(Date.UTC(2026, 11, 20, 12, m, s)).toISOString();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(at(0)) }); for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  st = store(); h.db = fakeDb(st); out = [];
  st.kv.push({ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: TX, msgProfileId: 'mp' } });
  // called before from numbers that aren't the ones a new contact with this area code would get
  st.events.push({ id: 'c1', type: 'call.dialed', phone: THEM, at: at(-9), payload: { source: 'twilio', from: TW[0] } }, { id: 'c2', type: 'call.dialed', phone: THEM, at: at(-8), payload: { source: 'twilio', carrier: 'telnyx', from: TX[1] } });
  vi.stubGlobal('fetch', async (u: string, i?: { method?: string; body?: string }) => {
    if (i?.method === 'POST' && u.endsWith('/Messages.json')) { out.push(`twilio ${new URLSearchParams(i.body).get('From')}`); return Response.json({ sid: `SM${n}` }); }
    if (u.endsWith('/v2/messages')) { out.push(`telnyx ${JSON.parse(i!.body!).from}`); return Response.json({ data: { id: `tx${n}` } }); }
    if (/\/Messages\/.+\.json$/.test(u)) return Response.json({ date_sent: new Date(h.sent).toUTCString() });
    if (u.includes('/10dlc/')) return Response.json({ phoneNumber: decodeURIComponent(u.split('/').pop()!), assignmentStatus: 'ASSIGNED' });
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: TW.map(phone_number => ({ phone_number })) });
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});
/** One delivery of a text with a photo to the real webhook: sent at one time, arriving at another. */
const arrive = async (on: string, id: string, text: string, sent: string, arrives = sent) => {
  vi.setSystemTime(new Date(arrives)); h.sent = sent;
  const r = on === 'telnyx'
    ? await telnyxIn(new Request('https://x/api/telnyx/events', { method: 'POST', body: JSON.stringify({ data: { event_type: 'message.received', occurred_at: sent, payload: { id, text, from: { phone_number: THEM }, to: [{ phone_number: TX[1] }], media: [{ url: 'https://x/1' }] } } }) }))
    : await twilioIn(new Request('https://x/api/twilio/sms-in', { method: 'POST', body: new URLSearchParams({ MessageSid: id, From: THEM, To: TW[0], Body: text, NumMedia: '1', MediaUrl0: 'https://x/1' }).toString() }));
  return r.status;
};
const kinds = [{ via: 'reminder' }, {}, { via: 'claude' }];
const sendAll = async (over: string) => { h.out = over; const all = []; for (const k of kinds) all.push(await sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: `Hi ${++n}`, key: `k${n}`, ...k })); return all; };
const own = (over: string) => `${over} ${over === 'twilio' ? TW[0] : TX[1]}`;

describe.each([['twilio', 'telnyx'], ['telnyx', 'twilio'], ['twilio', 'twilio'], ['telnyx', 'telnyx']])('a reply on %s, then texts through %s', (on, over) => {
  const stopped = async () => { for (const r of await sendAll(over)) expect(r).toMatchObject({ status: 403, refused: 'stop' }); expect(out).toEqual([]); };
  const goes = async () => { for (const r of await sendAll(over)) expect(r).toMatchObject({ ok: true }); expect(out).toEqual(kinds.map(() => own(over))); };
  it('S1: STOP with a photo while the text can\'t be saved: asked for again, blocked before and after the repeats, kept once', async () => {
    st.down = 'quo_events'; expect(await arrive(on, 'm1', 'STOP', at(10))).toBe(503);
    st.down = ''; await stopped();
    for (const s of [5, 9]) expect(await arrive(on, 'm1', 'STOP', at(10), at(10, s))).toBe(200);
    expect(st.events.filter(e => e.type === 'message.received')).toHaveLength(1); await stopped();
  });
  it('S1: the database is down while sending: held, no carrier asked', async () => {
    await arrive(on, 'm1', 'STOP', at(10));
    for (const d of ['kv', 'quo_events'] as const) { st.down = d; for (const r of await sendAll(over)) expect(r).toMatchObject({ status: 503, held: true }); } expect(out).toEqual([]);
  });
  it('S2: an older START arriving late stays blocked; one really sent later is texted from their same number', async () => {
    await arrive(on, 'm1', 'STOP', at(10)); await stopped();
    await arrive(on, 'm2', 'START', at(0), at(10, 10)); await stopped();
    await arrive(on, 'm3', 'START', at(20)); await goes();
    expect(st.kv.filter(r => r.key === 'dispatch-line').map(r => r.part)).toEqual([`8045550999:${over}`]);
  });
});
