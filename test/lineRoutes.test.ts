// Calls: each carrier dials from the contact's own number there, or not at all. Nothing is dialed.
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
const dialedFrom = (from: string, more: object = {}) => st.events.push({ type: 'call.dialed', phone: THEM, at: '2026-12-01T10:00:00Z', payload: { source: 'twilio', from, ...more } });
const kept = () => st.kv.filter(r => r.key === 'dispatch-line').map(r => r.part);
const json = (b: object) => new Request('https://x', { method: 'POST', body: JSON.stringify(b), headers: { authorization: 'Bearer t' } });
const viaTwilio = async () => (await voice(new Request('https://x', { method: 'POST', body: `From=client:a&To=${encodeURIComponent(THEM)}&CallSid=CA1` }))).text();
const viaTelnyx = async () => { h.did = []; await telnyx(json({ data: { event_type: 'call.initiated', payload: { call_control_id: 'c', connection_id: 'br', state: 'parked', to: THEM, client_state: Buffer.from('{"a":"a"}').toString('base64') } } })); return h.did; };
const ask = async (via?: string) => (await optout(json({ call: THEM, via }))).json();

it('each carrier dials from its own lasting number, whatever the other did', async () => {
  dialedFrom(TX, { carrier: 'telnyx' }); expect(await viaTwilio()).toContain(TW); expect(await viaTelnyx()).toEqual([`transfer ${TX}`]);
  expect(await ask('twilio')).toEqual({ call: 'ok' }); expect(await ask('telnyx')).toEqual({ call: 'ok' }); expect(kept().sort()).toEqual(['8045550999:telnyx', '8045550999:twilio']);
});
it.each([['twilio', {}], ['telnyx', { carrier: 'telnyx' }]])('their only %s number has left: not dialed, the screen is told why, nothing kept', async (via, more) => {
  dialedFrom('+12025550111', more); expect(await ask(via)).toEqual({ call: 'unknown', why: expect.stringContaining('(202) 555-0111') });
  if (via === 'twilio') expect(await viaTwilio()).not.toContain('<Dial'); else expect(await viaTelnyx()).toEqual(['hangup']);
  expect(kept()).toEqual([]);
});
it('the database can\'t say: nothing is dialed on either', async () => {
  st.down = 'quo_events'; expect(await ask('twilio')).toMatchObject({ call: 'unknown', why: expect.any(String) });
  expect(await viaTwilio()).not.toContain('<Dial'); expect(await viaTelnyx()).toEqual(['hangup']);
});
it('Do Not Call still comes first, and an agent off Dispatch calling is asked nothing new', async () => {
  expect(await ask()).toEqual({ call: 'ok' }); expect(kept()).toEqual([]);
  st.kv.push({ key: 'dispatch-library-dnc', part: THEM.slice(2), value: {} }); expect(await ask('twilio')).toEqual({ call: 'blocked' }); expect(kept()).toEqual([]);
});
