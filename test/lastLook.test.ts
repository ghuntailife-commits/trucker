// A STOP saved while Dispatch is still getting a text ready must hold that text (Codex on 626e993, 2026-12-29; George: "Fix
// the timing gap, accept the rest"). Every way a text leaves, with the STOP landing in the middle of each step before it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inLog, net, reset, t, telnyxReq, THEM, TW, TX, twilioForm, twilioReq, w } from './textWorld';
vi.mock('../src/live/server', async () => (await import('./textWorld')).live);
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));
vi.mock('../src/quo/keys', () => ({ quoKeyFor: () => 'k' }));
import { POST as twilioIn } from '../app/api/twilio/sms-in/route';
import { POST as telnyxIn } from '../app/api/telnyx/events/route';
import { POST as quoSend } from '../app/api/quo/send/route';

let sendText: typeof import('../src/twilio/sendText').sendText;
beforeEach(async () => {
  vi.resetModules();   // so the Twilio setup is looked at each time
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(t(1)) }); reset();
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  vi.stubGlobal('fetch', net);
  ({ sendText } = await import('../src/twilio/sendText'));
});
const PIC = `data:image/png;base64,${Buffer.from('fictional picture').toString('base64')}`;
const base = { agentId: 'ann', base: 'https://x', to: THEM, content: 'See you soon' };
type Out = { ok?: boolean; refused?: string; held?: boolean; duplicate?: boolean };
const over = (out: string, more: object = {}) => async (): Promise<Out> => { w.out = out; return await sendText({ ...base, ...more }) as Out; };
const ways: [string, () => Promise<Out>][] = [
  ...['twilio', 'telnyx'].flatMap((c): [string, () => Promise<Out>][] => [
    [`${c}, typed`, over(c)], [`${c}, a reminder`, over(c, { via: 'reminder', key: 'reminder:ann:1' })], [`${c}, a picture`, over(c, { media: PIC })],
    [`${c}, the connector`, over(c, { via: 'claude', key: 'mcp:1' })], [`${c}, a number they asked for`, over(c, { fromWanted: c === 'twilio' ? TW : TX })]]),
  ['Quo', async () => await (await quoSend(new Request('https://x', { method: 'POST', body: JSON.stringify({ to: THEM, content: 'Hi' }) }))).json() as Out],
];
const stop = async (on: string) => expect((on === 'telnyx' ? await telnyxIn(telnyxReq('s', 'STOP', { at: t(1), pics: 1 })) : await twilioIn(twilioReq(twilioForm('s', 'STOP', 1)))).status).toBe(200);
const claims = () => w.kv.filter(r => r.key === 'dispatch-text-once');

describe.each(ways)('%s', (_, send) => {
  it.each(['twilio list', 'telnyx list', 'claim'].flatMap(s => ['twilio', 'telnyx'].map(on => [s, on])))('a photo STOP saved during the %s, texted on %s: nothing goes and nothing looks sent', async (step, on) => {
    w.during[step] = () => stop(on);
    expect(await send()).toMatchObject({ refused: 'stop' }); expect(w.posts).toEqual([]); expect(claims()).toEqual([]);
    expect(w.during).toEqual({});   // it did land in the middle
    expect(await send()).toMatchObject({ refused: 'stop' }); expect(w.posts).toEqual([]);
  });
  it('put on Do Not Call in the middle: nothing goes', async () => {
    w.during.claim = async () => { w.kv.push({ key: 'dispatch-library-dnc', part: '8045550999', value: {} }); };
    expect(await send()).toMatchObject({ refused: 'blocked' }); expect(w.posts).toEqual([]);
  });
  it('the last look can\'t be read: held, and it can go later', async () => {
    w.during.claim = async () => { w.readsDown = true; };
    expect(await send()).toMatchObject({ held: true }); expect(w.posts).toEqual([]); expect(claims()).toEqual([]);
    w.readsDown = false; expect(await send()).toMatchObject({ ok: true }); expect(w.posts).toHaveLength(1);
  });
  it('an ordinary reply in the middle changes nothing, and it goes once', async () => {
    w.during.claim = async () => { await telnyxIn(telnyxReq('h', 'See you then', { at: t(1) })); };
    expect(await send()).toMatchObject({ ok: true }); expect(await send()).toMatchObject({ duplicate: true }); expect(w.posts).toHaveLength(1);
  });
  it('two at once: one goes', async () => { await Promise.all([send(), send()]); expect(w.posts).toHaveLength(1); });
  it('a START confirmed at the send still counts at the last look, unless a new STOP came', async () => {
    const ev = (id: string, text: string, at: string) => ({ id: `message.received:${id}`, type: 'message.received', phone: THEM, at, payload: { source: 'twilio', data: { object: { id, text } } } });
    w.events.push(ev('o', 'STOP', t(-20)), ev('g', 'START', t(-10))); inLog('o', 'STOP', t(-20)); inLog('g', 'START', t(-10));
    w.during.claim = () => stop('telnyx'); expect(await send()).toMatchObject({ refused: 'stop' });
    w.events = w.events.filter(e => e.id !== 'message.received:s'); w.kv = w.kv.filter(r => r.part !== 'message.received:s');
    expect(await send()).toMatchObject({ ok: true }); expect(w.posts).toHaveLength(1);
  });
});
it('a STOP saved during the Twilio setup, before any check', async () => {
  w.during.setup = () => stop('telnyx'); expect(await over('twilio')()).toMatchObject({ refused: 'stop' }); expect(w.during).toEqual({}); expect(w.posts).toEqual([]);
});
