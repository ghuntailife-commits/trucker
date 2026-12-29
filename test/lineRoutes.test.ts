// Calls: the number on file decides the carrier, and the server refuses the wrong one. Nothing is dialed.
import { beforeEach, expect, it, vi } from 'vitest';
const TW = '+13295550100', TX = '+18045550200', THEM = '+18045550999';
const h = vi.hoisted(() => ({ db: null as unknown, did: [] as string[] }));
vi.mock('../src/live/server', () => ({ adminDb: () => h.db, whoIsCalling: async () => ({ agentId: 'a', role: 'agent' }), teamSettings: async () => ({ twilioNumbers: '+13295550100', agents: [{ id: 'a', twilio: true }] }) }));
vi.mock('../src/twilio/server', async o => ({ ...await o<object>(), readTwilio: async (r: Request) => ({ p: Object.fromEntries(new URLSearchParams(await r.text())), q: new URL(r.url).searchParams, base: 'https://x' }), dialsToday: async () => ({}) }));
vi.mock('../src/telnyx/server', async o => ({ ...await o<object>(), validTelnyx: async () => true, telnyxApi: async () => { throw new Error('off'); },
  callAction: async (_i: string, a: string, b: { from?: string }) => { h.did.push(b?.from ? `${a} ${b.from}` : a); return {}; } }));
import { fakeDb, store } from './fakeKv';
import { POST as voice } from '../app/api/twilio/voice/route';
import { POST as telnyx } from '../app/api/telnyx/events/route';
import { POST as optout } from '../app/api/optout/route';

let st = store();
beforeEach(() => { vi.stubEnv('TELNYX_API_KEY', 'k'); vi.stubEnv('TELNYX_PUBLIC_KEY', 'p'); h.did = []; st = store(); h.db = fakeDb(st);
  st.kv.push({ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { browserId: 'br', appId: 'ap', numbers: [TX] } }); });
const line = (n: string) => st.kv.push({ key: 'dispatch-line', part: THEM.slice(2), value: { n: n.slice(2) } });
const json = (b: object) => new Request('https://x', { method: 'POST', body: JSON.stringify(b), headers: { authorization: 'Bearer t' } });
const viaTwilio = async () => (await voice(new Request('https://x', { method: 'POST', body: `From=client:a&To=${encodeURIComponent(THEM)}&CallSid=CA1` }))).text();
const viaTelnyx = async () => { h.did = []; await telnyx(json({ data: { event_type: 'call.initiated', payload: { call_control_id: 'c', connection_id: 'br', state: 'parked', to: THEM, client_state: Buffer.from('{"a":"a"}').toString('base64') } } })); return h.did; };
const ask = async (via?: string) => (await optout(json({ call: THEM, via }))).json();

it('on Twilio: the screen is told Twilio, Twilio dials, Telnyx refuses', async () => {
  line(TW); expect(await ask('telnyx')).toEqual({ call: 'ok', line: { carrier: 'twilio' } });
  expect(await viaTwilio()).toContain(TW); expect(await viaTelnyx()).toEqual(['hangup']);
});
it('on Telnyx: the screen is told Telnyx, Telnyx dials, Twilio refuses', async () => {
  line(TX); expect(await ask('twilio')).toEqual({ call: 'ok', line: { carrier: 'telnyx' } });
  expect(await viaTelnyx()).toEqual([`transfer ${TX}`]); expect(await viaTwilio()).not.toContain('<Dial');
});
it('the database can\'t say: nothing is dialed on either', async () => {
  st.down = 'quo_events'; expect((await ask('twilio')).line.held).toBeTruthy();
  expect(await viaTwilio()).not.toContain('<Dial'); expect(await viaTelnyx()).toEqual(['hangup']);
});
it('Do Not Call still comes first, and an agent off Dispatch calling is asked nothing new', async () => {
  expect(await ask()).toEqual({ call: 'ok' }); expect(st.kv.some(r => r.key === 'dispatch-line')).toBe(false);
  st.kv.push({ key: 'dispatch-library-dnc', part: THEM.slice(2), value: {} }); expect(await ask('twilio')).toEqual({ call: 'blocked' });
});
