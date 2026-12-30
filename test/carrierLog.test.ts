// Nothing could be saved, so only the carriers know about the STOP: both are asked before each text (George, 2026-12-29).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inLog, net, reset, t, telnyxReq, THEM, TW, TX, twilioForm, twilioReq, w } from './textWorld';
vi.mock('../src/live/server', async () => (await import('./textWorld')).live);
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));
import { sendText } from '../src/twilio/sendText';
import { checkText } from '../src/optout/textGate';
import { adminDb } from '../src/live/server';
import { POST as twilioIn } from '../app/api/twilio/sms-in/route';
import { POST as telnyxIn } from '../app/api/telnyx/events/route';

let n = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(t(1)) }); reset();
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  vi.stubGlobal('fetch', net);
});
const send = (out: string) => { w.out = out; return sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: 'See you soon', via: 'claude', key: `r${n++}` }); };
const all = async (want: object, posts: string[] = []) => { w.posts = []; for (const out of ['twilio', 'telnyx']) expect(await send(out)).toMatchObject(want); expect(w.posts).toEqual(posts); };
const optout = (to = THEM, from = TX, at = t(0, 5)) => ({ from, to, keyword: 'STOP', created_at: at, messaging_profile_id: 'mp' });
/** The STOP as the carrier knows it, and one delivery to Dispatch. */
const stop = async (on: string, s: number, pics = 0) => {
  vi.setSystemTime(new Date(t(0, s)));
  if (on === 'telnyx') { w.optouts = [optout()]; return (await telnyxIn(telnyxReq('s', 'STOP', { at: t(0, 5), pics }))).status; }
  inLog('SMs', 'STOP', t(0, 5)); return (await twilioIn(twilioReq(twilioForm('SMs', 'STOP', pics)))).status;
};

describe.each(['twilio', 'telnyx'])('a STOP on %s that could not be saved anywhere', on => {
  it('is blocked on both carriers before the carrier tries again, and after', async () => {
    w.down = ['kv', 'quo_events']; expect(await stop(on, 5, on === 'twilio' ? 1 : 0)).toBe(503); w.down = [];
    vi.setSystemTime(new Date(t(0, 6))); await all({ refused: 'stop' });
    expect(await stop(on, 8)).toBe(200); await all({ refused: 'stop' });
  });
  it('is blocked when the carrier never tries again, and is kept from the first look on', async () => {
    w.down = ['kv', 'quo_events']; await stop(on, 5); w.down = [];
    vi.setSystemTime(new Date(t(59))); await all({ refused: 'stop' });
    expect(w.kv.filter(r => r.key === 'dispatch-library-textstop-8045550999')).toHaveLength(1);
    w.log = []; w.optouts = []; await all({ refused: 'stop' });   // an empty answer never clears it
  });
  it('a START known to be later still lifts it', async () => {
    w.down = ['kv', 'quo_events']; await stop(on, 5); w.down = []; await all({ refused: 'stop' });
    vi.setSystemTime(new Date(t(3))); await telnyxIn(telnyxReq('g', 'START', { at: t(3) })); await all({ ok: true }, ['twilio', 'telnyx']);
  });
});

const slow = () => new Promise<Response>(() => {}), page = (o: object) => () => Response.json(o);
describe('connector sends with a carrier that can\'t be read in full: held, whichever one is sending', () => {
  const held = { held: true, status: 503 };
  it.each([
    ['an error', () => Response.json({ message: 'suspended' }, { status: 401 })], ['no connection', () => Promise.reject(new Error('down'))], ['something else', page({})],
    ['a text without its words', page({ messages: [{ sid: 'SM1', direction: 'inbound', from: THEM, body: null }] })],
    ['more pages than we read', page({ messages: [], next_page_uri: '/2010-04-01/Accounts/AC1/Messages.json?Page=1' })],
  ])('Twilio: %s', async (_, f) => { w.twilioList = f as () => Response; await all(held); });
  it.each([
    ['an error', () => Response.json({ errors: [{ title: 'no' }] }, { status: 500 })], ['no connection', () => Promise.reject(new Error('down'))], ['no page count', page({ data: [] })],
    ['a hidden number', page({ data: [optout('+1804555****')], meta: { total_pages: 1 } })], ['a missing number', page({ data: [{ from: TX }], meta: { total_pages: 1 } })],
    ['more pages than we read', page({ data: [], meta: { total_pages: 21 } })], ['a later page failing', (p: number) => (p === 1 ? Response.json({ data: [], meta: { total_pages: 2 } }) : Response.json({}, { status: 500 }))],
  ])('Telnyx: %s', async (_, f) => { w.telnyxList = f as () => Response; await all(held); });
  it('too slow', async () => {
    const db = adminDb() as never;
    w.twilioList = slow; expect(await checkText(db, THEM, 40)).toBe('unknown');
    w.twilioList = null; w.telnyxList = slow; expect(await checkText(db, THEM, 40)).toBe('unknown');
    w.telnyxList = null; expect(await checkText(db, THEM, 400)).toBe('ok');
  });
  it('a STOP Dispatch already has is still a STOP', async () => { await stop('telnyx', 5); w.twilioList = page({}); await all({ refused: 'stop' }); });
});

it('both empty: the text goes', async () => { await all({ ok: true }, ['twilio', 'telnyx']); });
it('the contact may be on either side of a Telnyx opt-out, and may be on a later page; other people don\'t count', async () => {
  w.optouts = [optout('+18045550111'), optout('+18045550222', 'DISPATCH')]; await all({ ok: true }, ['twilio', 'telnyx']);
  w.optouts = [optout(TX, THEM)]; await all({ refused: 'stop' });
  reset(); w.telnyxList = p => Response.json({ data: p === 3 ? [optout()] : [], meta: { total_pages: 3 } }); await all({ refused: 'stop' });
});
it('only what they texted counts in Twilio\'s log, and a later page is read', async () => {
  w.log = [{ sid: 'SM1', direction: 'outbound-api', from: TW, body: 'STOP' }, { sid: 'SM2', direction: 'inbound', from: THEM, body: 'Stop by any time', date_created: t(0) }]; await all({ ok: true }, ['twilio', 'telnyx']);
  let i = 0; w.twilioList = () => Response.json(i++ % 2 ? { messages: [{ sid: 'SM3', direction: 'inbound', from: THEM, body: 'stop', date_created: t(0) }] } : { messages: [], next_page_uri: '/2010-04-01/Accounts/AC1/Messages.json?Page=1' });
  await all({ refused: 'stop' });
  expect(w.asked.some(u => u === 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json?Page=1')).toBe(true);
});
it('a STOP without a time in the log stays a STOP', async () => { w.log = [{ sid: 'SM1', direction: 'inbound', from: THEM, body: 'STOP' }]; await all({ refused: 'stop' }); });
it('KNOWN LIMIT: a STOP not yet in the carrier\'s list and saved nowhere can\'t be seen; once it shows, it blocks', async () => {
  w.down = ['kv', 'quo_events']; await stop('telnyx', 5, 1); w.down = []; w.optouts = [];
  await all({ ok: true }, ['twilio', 'telnyx']);
  w.optouts = [optout()]; await all({ refused: 'stop' });
});

describe.each([['an agent\'s text', {}], ['an appointment reminder', { via: 'reminder', key: 'reminder:ann:c1' }]])('%s when carrier records are incomplete', (_, how) => {
  const manual = () => sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: 'Hi', ...how });
  it('a Telnyx response without a page count does not block or duplicate a manual send', async () => {
    w.telnyxList = page({ data: [] });
    expect(await manual()).toMatchObject({ ok: true });
    expect(await manual()).toMatchObject({ duplicate: true });
    expect(w.posts).toEqual(['twilio']);
  });
  it('a missing page count does not hide a STOP in the response', async () => {
    w.telnyxList = page({ data: [optout()] });
    expect(await manual()).toMatchObject({ refused: 'stop' });
    expect(w.posts).toEqual([]);
  });
  it('a timeout keeps STOPs already seen and never skips a failed local check', async () => {
    const check = () => checkText(adminDb() as never, THEM, 60, new Map(), 'manual');
    w.twilioList = slow;
    expect(await check()).toBe('ok');
    w.optouts = [optout()];
    expect(await check()).toBe('stop');
    w.readsDown = true;
    expect(await check()).toBe('unknown');
  });
  it('a missing Twilio id does not hide an inbound STOP', async () => {
    w.twilioList = page({ messages: [{ direction: 'inbound', from: THEM, body: 'STOP' }] });
    expect(await manual()).toMatchObject({ refused: 'stop' });
    expect(w.posts).toEqual([]);
  });
  it('a failed second page does not hide a STOP from the first', async () => {
    w.telnyxList = i => i === 1 ? Response.json({ data: [optout()], meta: { total_pages: 2 } }) : Response.json({}, { status: 500 });
    expect(await manual()).toMatchObject({ refused: 'stop' });
    expect(w.posts).toEqual([]);
  });
  it('a STOP from Twilio still blocks when Telnyx fails', async () => {
    w.telnyxList = page({}); inLog('SMs', 'STOP', t(0, 5));
    expect(await manual()).toMatchObject({ refused: 'stop' });
    expect(w.posts).toEqual([]);
  });
  it('a failed lookup cannot bypass the team list or a STOP arriving during the claim', async () => {
    w.telnyxList = page({});
    w.kv.push({ key: 'dispatch-library-dnc', part: THEM.slice(2), value: {} });
    expect(await manual()).toMatchObject({ refused: 'blocked' });
    reset(); w.telnyxList = page({});
    w.during.claim = () => stop('twilio', 7);
    expect(await manual()).toMatchObject({ refused: 'stop' });
    expect(w.posts).toEqual([]);
  });
});
