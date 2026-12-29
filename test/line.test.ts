// One number per contact, for good (George, 2026-12-29). Made-up numbers, a stand-in database.
import { beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LINE_KEY, LINE_UNSURE, lineFor, type LineAsk } from '../src/phone/line';
import { fakeDb, store } from './fakeKv';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200', '+19195550201'], THEM = '+18045550999';
let st = store(), db = fakeDb(st) as unknown as SupabaseClient, clock = 0;
beforeEach(() => { st = store(); db = fakeDb(st) as unknown as SupabaseClient; clock = 0; });
const ev = (type: string, n: string) => st.events.push({ type, phone: THEM, at: new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString(), payload: type === 'message.received' ? { data: { object: { to: n } } } : { from: n } });
const ask = (o: Partial<LineAsk> = {}) => lineFor(db, THEM, { twilio: TW, telnyx: TX, prefer: 'telnyx', use: 'call', canText: async () => true, ...o });
const text = (o: Partial<LineAsk> = {}) => ask({ use: 'text', prefer: 'twilio', ...o });
const kept = () => st.kv.filter(r => r.key === LINE_KEY).map(r => (r.value as { n: string }).n);

describe('a new contact', () => {
  it('called on Telnyx first: texts use that number', async () => {
    const a = await ask(); expect(a).toEqual({ carrier: 'telnyx', from: TX[0] }); expect(await text()).toEqual(a);
  });
  it('texted on Twilio first: calls use that number, also for an agent on Telnyx', async () => {
    const a = await text(); expect(a).toEqual({ carrier: 'twilio', from: TW[1] }); expect(await ask()).toEqual(a);
  });
  it('a call and texts at the same moment agree on one number', async () => {
    const all = await Promise.all([ask(), text(), ask({ prefer: 'twilio' }), text({ prefer: 'telnyx' }), ask()]);
    expect(new Set(all.map(x => JSON.stringify(x))).size).toBe(1); expect(kept()).toHaveLength(1);
  });
  it('a first text never starts on a number that can\'t text', async () => {
    for (const no of [false, null]) { st.kv.length = 0; expect(await text({ prefer: 'telnyx', canText: async () => no })).toEqual({ carrier: 'twilio', from: TW[1] }); }
    st.kv.length = 0; expect(await text({ twilio: [], canText: async () => null })).toHaveProperty('held'); expect(kept()).toEqual([]);
  });
});
describe('nothing moves it', () => {
  beforeEach(async () => { await ask(); });
  it('the team or the agent switching carrier', async () => { for (const prefer of ['twilio', 'telnyx'] as const) expect(await ask({ prefer })).toEqual({ carrier: 'telnyx', from: TX[0] }); });
  it('the daily cap', async () => { expect(await ask({ used: async () => ({ '8045550200': 999 }), cap: 10 })).toEqual({ carrier: 'telnyx', from: TX[0] }); });
  it('later events or another sender', async () => { ev('message.sent', TW[0]); expect(await text({ wanted: TW[0] })).toEqual({ carrier: 'telnyx', from: TX[0] }); });
  it('the number moving to the other carrier', async () => { expect(await ask({ twilio: [...TW, TX[0]], telnyx: [TX[1]] })).toEqual({ carrier: 'twilio', from: TX[0] }); });
  it('the number leaving Dispatch: held, not replaced', async () => { expect(await ask({ telnyx: [TX[1]] })).toEqual({ held: expect.stringContaining('(804) 555-0200') }); });
});
describe('contacts from before', () => {
  it('one known number is kept', async () => { ev('call.dialed', TX[1]); expect(await text()).toEqual({ carrier: 'telnyx', from: TX[1] }); });
  it('two known numbers: the latest that can call and text, then only that one', async () => {
    ev('message.sent', TW[0]); ev('call.dialed', TX[1]);
    expect(await ask({ canText: async () => null })).toEqual({ carrier: 'twilio', from: TW[0] });   // Telnyx texting not approved
    expect(await ask()).toEqual({ carrier: 'twilio', from: TW[0] });   // and it stays after approval
    st.kv.length = 0; expect(await ask()).toEqual({ carrier: 'telnyx', from: TX[1] });
  });
  it('a number we no longer have is passed over', async () => { ev('call.dialed', TW[0]); ev('call.dialed', '+12025550111'); expect(await ask()).toEqual({ carrier: 'twilio', from: TW[0] }); });
  it('a long history is read to the end', async () => {
    ev('call.dialed', TW[0]); for (let i = 0; i < 1200; i++) ev('message.received', '+12025550111');
    expect(await ask()).toEqual({ carrier: 'twilio', from: TW[0] });
  });
});
describe('when something can\'t be read, it is held and nothing is kept', () => {
  it.each(['kv', 'quo_events'] as const)('%s is down', async t => { st.down = t; expect(await ask()).toEqual({ held: LINE_UNSURE }); expect(kept()).toEqual([]); });
  it('one carrier\'s numbers can\'t be read', async () => { for (const o of [{ telnyx: null }, { twilio: null }]) expect(await ask(o)).toEqual({ held: LINE_UNSURE }); expect(kept()).toEqual([]); });
  it('a slow database', async () => { expect(await lineFor(db, THEM, { twilio: TW, telnyx: TX, prefer: 'twilio', use: 'call', canText: async () => true, used: () => new Promise(() => {}) }, 30)).toEqual({ held: LINE_UNSURE }); });
});
describe('an asked-for sender', () => {
  it('starts a new contact, if it is ours and can text', async () => {
    expect(await text({ wanted: '+12025550111' })).toHaveProperty('held'); expect(await text({ wanted: TX[0], canText: async () => null })).toHaveProperty('held'); expect(kept()).toEqual([]);
    expect(await text({ wanted: TX[0] })).toEqual({ carrier: 'telnyx', from: TX[0] });
  });
});
