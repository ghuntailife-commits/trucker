// Replies Twilio has that Dispatch never saved. Fictional numbers, mocked Twilio.
import { beforeEach, expect, it, vi } from 'vitest';
import { net, reset, t, THEM, TW, w } from './textWorld';
const me = vi.hoisted(() => ({ role: 'admin' }));
vi.mock('../src/live/server', async () => ({ ...(await import('./textWorld')).live, whoIsCalling: async () => ({ agentId: 'ann', role: me.role }) }));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 'a' }) }));
import { GET, POST } from '../app/api/twilio/missed/route';
import { sendText } from '../src/twilio/sendText';

const msg = (sid: string, body: string, m: number, more = {}) => ({ sid, body, direction: 'inbound', from: THEM, to: TW, num_media: '0', date_created: new Date(t(m)).toUTCString(), ...more });
const count = async (since = '2026-12-20') => (await GET(new Request(`https://x/api/twilio/missed?since=${since}`))).json();
const save = async () => (await POST(new Request('https://x/api/twilio/missed', { method: 'POST', body: JSON.stringify({ since: '2026-12-20' }) }))).json();
beforeEach(() => { me.role = 'admin'; vi.useFakeTimers({ toFake: ['Date'], now: new Date(t(50)) }); reset(); vi.stubGlobal('fetch', async (u: string, i?: { method?: string; body?: string }) => (u.includes('/Media.json') ? Response.json({ media_list: [{ uri: '/2010-04-01/Accounts/AC1/Messages/SM3/Media/ME1.json' }] }) : net(u, i))); vi.spyOn(console, 'error').mockImplementation(() => {}); });

it('counts what is missing without changing anything, then saves each once, at the time Twilio got it', async () => {
  w.events.push({ id: 'message.received:SM1', type: 'message.received', phone: THEM, at: t(1), agent_id: 'ann', payload: {} }, { id: 'message.sent:SMo', type: 'message.sent', phone: THEM, at: t(0), agent_id: 'ann', payload: {} });
  w.log = [msg('SM1', 'Hi', 1), msg('SM2', 'See you at 9', 2), msg('SM3', '', 3, { num_media: '1' }), msg('SMo', 'Ours', 4, { direction: 'outbound-api' })];
  const before = JSON.stringify([w.events, w.kv]);
  expect(await count()).toMatchObject({ looked: 3, missing: 2, stops: 0, saved: 0, byDay: { '2026-12-20': 2 } });
  expect(JSON.stringify([w.events, w.kv])).toBe(before);
  expect(await save()).toMatchObject({ missing: 2, saved: 2, failed: 0 });
  expect(w.events.find(e => e.id === 'message.received:SM2')).toMatchObject({ phone: THEM, at: t(2), agent_id: 'ann', applied: false, payload: { source: 'twilio', timed: 'origin', data: { object: { text: 'See you at 9', to: TW } } } });
  expect(w.events.find(e => e.id === 'message.received:SM3')).toMatchObject({ payload: { data: { object: { text: '[a picture]', media: ['https://api.twilio.com/2010-04-01/Accounts/AC1/Messages/SM3/Media/ME1'] } } } });
  expect(await save()).toMatchObject({ missing: 0, saved: 0 }); expect(w.events).toHaveLength(4); expect(w.posts).toEqual([]);
});
it('a missed STOP blocks texts once it is saved; a later START lifts it', async () => {
  w.log = [msg('SM1', 'STOP', 1)];
  expect(await count()).toMatchObject({ missing: 1, stops: 1 }); await save();
  expect(await sendText({ agentId: 'ann', to: THEM, content: 'Hi' })).toMatchObject({ refused: 'stop' });
  w.log.push(msg('SM2', 'START', 2)); await save();
  expect(await sendText({ agentId: 'ann', to: THEM, content: 'Hi' })).toMatchObject({ ok: true });
});
it('says so when a text could not be saved or the log could not be read, and only the admin may use it', async () => {
  w.log = [msg('SM1', 'Hi', 1)]; w.down = ['quo_events'];
  expect(await save()).toMatchObject({ missing: 1, saved: 0, failed: 1 });
  w.down = []; w.twilioList = () => Response.json({ message: 'busy' }, { status: 500 }); expect(await count()).toEqual({ error: 'busy' });
  for (const bad of ['', 'yesterday', '2026-01-01']) expect((await count(bad)).error).toMatch(/last 60 days/);
  me.role = 'agent'; expect((await count()).error).toMatch(/Only the admin/);
});
