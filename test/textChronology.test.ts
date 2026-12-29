// One text is one decision, and only a START known to be later lifts a STOP (George, 2026-12-29, Priority 1 items 1 to 3).
// The carriers' own lists stay empty here, so this is Dispatch's own records doing the work (the lists: carrierLog.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inLog, net, reset, t, telnyxReq, THEM, twilioForm, twilioReq, w } from './textWorld';
vi.mock('../src/live/server', async () => (await import('./textWorld')).live);
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));

let n = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); reset();
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  vi.stubGlobal('fetch', net);
  w.twilioList = () => Response.json({ messages: [] });
});
/** One delivery, arriving at `arrives`. `at` = when the carrier got it. `lookup: false` = the carrier can't be asked. */
const arrive = async (on: string, id: string, text: string, o: { at?: string; arrives: string; pics?: number; lookup?: boolean }) => {
  vi.setSystemTime(new Date(o.arrives)); w.lookup = o.lookup ?? true;
  if (on === 'telnyx') return (await (await import('../app/api/telnyx/events/route')).POST(telnyxReq(id, text, o))).status;
  if (o.at) inLog(id, text, o.at, o.arrives);
  return (await (await import('../app/api/twilio/sms-in/route')).POST(twilioReq(twilioForm(id, text, o.pics)))).status;
};
const both = async () => { const all = []; for (const out of ['twilio', 'telnyx']) { w.out = out; all.push(await (await import('../src/twilio/sendText')).sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: 'See you soon', via: 'reminder', key: `r${n++}` })); } return all; };
const blocked = async () => { w.posts = []; for (const r of await both()) expect(r).toMatchObject({ refused: 'stop' }); expect(w.posts).toEqual([]); };
const allowed = async () => { w.posts = []; for (const r of await both()) expect(r).toMatchObject({ ok: true }); expect(w.posts).toEqual(['twilio', 'telnyx']); };
const only = async (table: string, f: () => Promise<number>) => { w.down = [table === 'kv' ? 'quo_events' : 'kv']; const s = await f(); w.down = []; return s; };
const key = 'dispatch-library-textstop-8045550999';

describe('1. a START from before the STOP, delivered after it', () => {
  it('Twilio got it at :00, the STOP came at :05, Twilio called at :10: still stopped', async () => {
    await arrive('telnyx', 's', 'STOP', { at: t(0, 5), arrives: t(0, 5), pics: 1 }); await blocked();
    await arrive('twilio', 'g', 'START', { at: t(0, 0), arrives: t(0, 10) }); await blocked();
  });
  it('its time can\'t be looked up and it arrives at :26, or an hour later: still stopped', async () => {
    await arrive('telnyx', 's', 'STOP', { at: t(0, 5), arrives: t(0, 5), pics: 1 });
    await arrive('twilio', 'g', 'START', { at: t(0, 0), arrives: t(0, 26), lookup: false }); await blocked();
    vi.setSystemTime(new Date(t(59))); await blocked();
    w.lookup = true; await blocked();   // now Twilio can say, and it really was earlier
  });
  it.each(['twilio', 'telnyx'])('a really later START on %s counts, also when its time is only learned at the send', async on => {
    await arrive('telnyx', 's', 'STOP', { at: t(0, 5), arrives: t(0, 5), pics: 1 });
    await arrive(on, 'g', 'START', { at: on === 'twilio' ? t(0, 20) : undefined, arrives: t(0, 26), lookup: false }); await blocked();
    w.received.g = t(0, 20); w.lookup = true; await allowed();
  });
  it.each(['twilio', 'telnyx'])('the same second is a tie on %s, and stays stopped', async on => {
    await arrive(on, 's', 'STOP', { at: '2026-12-20T12:00:05.200Z', arrives: t(0, 6) });
    await arrive('telnyx', 'g', 'START', { at: '2026-12-20T12:00:05.900Z', arrives: t(0, 7) }); await blocked();
    await arrive('telnyx', 'g2', 'START', { at: t(0, 6), arrives: t(0, 8) }); await allowed();
  });
  it('a STOP or START without any time: the STOP counts, the START does not', async () => {
    await arrive('telnyx', 's', 'STOP', { arrives: t(1) }); await blocked();
    await arrive('telnyx', 'g', 'START', { arrives: t(30) }); await blocked();
    await arrive('telnyx', 'g2', 'START', { at: t(31), arrives: t(31) }); await allowed();
  });
});

describe('2. a START delivered again does not get newer', () => {
  it.each(['kv', 'quo_events'])('only %s saved the first time, with its real time; the repeat can\'t be looked up', async first => {
    await arrive('telnyx', 's', 'STOP', { at: t(10), arrives: t(10), pics: 1 });
    expect(await only(first, () => arrive('twilio', 'g', 'START', { at: t(0), arrives: t(10, 11) }))).toBe(first === 'kv' ? 503 : 200); await blocked();
    for (const s of [21, 35, 50]) { expect(await arrive('twilio', 'g', 'START', { arrives: t(10, s), lookup: false })).toBe(200); await blocked(); }
    expect(w.events.filter(e => e.type === 'message.received')).toHaveLength(2);
  });
  it('a really later START, saved in one place only, works at once and after its repeats', async () => {
    await arrive('telnyx', 's', 'STOP', { at: t(10), arrives: t(10) });
    await only('kv', () => arrive('twilio', 'g', 'START', { at: t(11), arrives: t(11) })); await allowed();
    await arrive('twilio', 'g', 'START', { arrives: t(12), lookup: false }); await allowed();
  });
});

describe('3. a STOP delivered again does not get newer', () => {
  it.each(['kv', 'quo_events'])('only %s saved it at :00, START at :03, the same STOP again at :08: the START stands', async first => {
    await only(first, () => arrive('twilio', 's', 'STOP', { arrives: t(0, 0), pics: 1 })); await blocked();
    await arrive('telnyx', 'g', 'START', { at: t(0, 3), arrives: t(0, 3) }); await allowed();
    for (const s of [8, 20, 40]) { expect(await arrive('twilio', 's', 'STOP', { arrives: t(0, s), pics: 1 })).toBe(200); await allowed(); }
    await arrive('twilio', 's2', 'STOP', { arrives: t(2) }); await blocked();   // a new STOP is a new decision
  });
  it('nothing saved at :00, START at :03, STOP saved at :08: stopped until Twilio says when it got the STOP', async () => {
    w.down = ['kv', 'quo_events']; expect(await arrive('twilio', 's', 'STOP', { at: t(0, 0), arrives: t(0, 0) })).toBe(503); w.down = [];
    await arrive('telnyx', 'g', 'START', { at: t(0, 3), arrives: t(0, 3) });
    await arrive('twilio', 's', 'STOP', { arrives: t(0, 8), lookup: false }); await blocked();
    w.lookup = true; await allowed();
  });
});

describe('copies already kept that don\'t agree', () => {
  const ev = (id: string, text: string, at: string, more = {}) => ({ id: `message.received:${id}`, type: 'message.received', phone: THEM, at, payload: { source: 'twilio', data: { object: { id, text } }, ...more } });
  const small = (id: string, value: object) => ({ key, part: `message.received:${id}`, value });
  it('are read as one text: a known time first, else the earliest arrival, else a STOP', async () => {
    w.lookup = false;
    w.events.push(ev('s', 'STOP', t(10), { timed: 'origin' }), ev('g', 'START', t(20)));
    w.kv.push(small('g', { word: 'start', at: Date.parse(t(5)), proof: true })); await blocked();
    w.kv.push(small('s', { word: 'stop', at: Date.parse(t(2)), proof: true })); await allowed();
    w.kv.push(small('g2', { word: 'start', at: null })); w.events.push(ev('g2', 'STOP', t(30))); await blocked();
  });
  it('a time marked as known by the version before this one is not trusted', async () => {
    w.lookup = false;
    w.events.push(ev('s', 'STOP', t(10), { timed: 'origin' }), ev('g', 'START', t(20), { timed: 'carrier' }));
    w.kv.push(small('g', { word: 'start', at: Date.parse(t(20)), sure: true })); await blocked();
  });
  it('a START that is live today, with an arrival time only, works once its carrier confirms it', async () => {
    w.lookup = false;
    w.events.push(ev('s', 'STOP', t(10)), ev('g', 'START', t(20))); await blocked();
    inLog('s', 'STOP', t(10)); inLog('g', 'START', t(20)); w.lookup = true; await allowed();
  });
  it('a START far down a long history is still found when the STOP above it turns out to be older', async () => {
    w.events.push(ev('s', 'STOP', t(40)), ev('g', 'START', t(3), { timed: 'origin' }), ...Array.from({ length: 700 }, (_, i) => ev(`h${i}`, 'Hello', new Date(Date.parse(t(4)) + i * 1000).toISOString())));
    inLog('s', 'STOP', t(1)); await allowed();
  });
});

it('Quo: its own time for the text counts, arrival alone does not', async () => {
  const row = (id: string, text: string, at: string, createdAt?: string) => ({ id: `message.received:${id}`, type: 'message.received', phone: THEM, at, payload: { data: { resource: { id, text, createdAt } } } });
  w.events.push(row('s', 'STOP', t(10), t(10)), row('g', 'START', t(20))); await blocked();
  w.events.push(row('g2', 'START', t(21), t(9))); await blocked();
  w.events.push(row('g3', 'START', t(22), t(22))); await allowed();
});
it('the same text delivered several times at once is kept once in each place', async () => {
  await arrive('telnyx', 's', 'STOP', { at: t(10), arrives: t(10) });
  await Promise.all([1, 2, 3, 4].map(s => arrive('twilio', 'g', 'START', { at: t(0), arrives: t(10, s), lookup: s % 2 === 0 })));
  expect(w.events.filter(e => e.id === 'message.received:g')).toHaveLength(1);
  expect(w.kv.filter(r => r.part === 'message.received:g')).toHaveLength(1); await blocked();
});
it('a new server instance answers the same', async () => {
  await arrive('telnyx', 's', 'STOP', { at: t(10), arrives: t(10), pics: 1 });
  await only('kv', () => arrive('twilio', 'g', 'START', { at: t(0), arrives: t(10, 11) }));
  vi.resetModules(); await arrive('twilio', 'g', 'START', { arrives: t(10, 21), lookup: false });
  vi.resetModules(); await blocked();
  vi.resetModules(); await arrive('twilio', 'g2', 'START', { at: t(12), arrives: t(12) });
  vi.resetModules(); await allowed();
});
