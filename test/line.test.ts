// One number per contact on each carrier, for good (George, 2026-12-29). Made-up numbers, a stand-in database.
import { beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LINE_KEY, LINE_UNSURE, lineFor, type LineAsk } from '../src/phone/line';
import { fakeDb, store } from './fakeKv';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200', '+19195550201'], THEM = '+18045550999', GONE = '+12025550111';
let st = store(), db = fakeDb(st) as unknown as SupabaseClient, clock = 0;
beforeEach(() => { st = store(); db = fakeDb(st) as unknown as SupabaseClient; clock = 0; });
const ev = (type: string, n: string, more: object = {}) => st.events.push({ type, phone: THEM, at: new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString(),
  payload: { source: 'twilio', ...(TX.includes(n) ? { carrier: 'telnyx' } : {}), ...(type === 'message.received' ? { data: { object: { to: n } } } : { from: n }), ...more } });
const call = (o: Partial<LineAsk> = {}) => lineFor(db, THEM, { carrier: 'twilio', pool: TW, use: 'call', elsewhere: async () => TX, ...o });
const text = (o: Partial<LineAsk> = {}) => call({ use: 'text', ...o });
const txCall = (o: Partial<LineAsk> = {}) => call({ carrier: 'telnyx', pool: TX, elsewhere: async () => TW, ...o });
const kept = () => st.kv.filter(r => r.key === LINE_KEY).map(r => `${r.part} ${(r.value as { n: string }).n}`).sort();

describe('an agent who calls through Twilio', () => {
  it('called first: texts use that number', async () => { const a = await call(); expect(a).toEqual({ from: TW[1] }); expect(await text()).toEqual(a); });
  it('texted first from an asked-for number: calls use that number', async () => { expect(await text({ wanted: TW[0] })).toEqual({ from: TW[0] }); expect(await call()).toEqual({ from: TW[0] }); });
  it('a call and texts at the same moment agree', async () => {
    const all = await Promise.all([call(), text({ wanted: TW[0] }), call({ used: async () => ({ '8045550101': 99 }), cap: 1 }), text()]);
    expect(new Set(all.map(x => JSON.stringify(x))).size).toBe(1); expect(kept()).toHaveLength(1);
  });
});
it('an agent who calls through Telnyx: one lasting number for calls, one for texts, neither moves the other', async () => {
  for (let i = 0; i < 2; i++) { expect(await txCall()).toEqual({ from: TX[0] }); ev('call.dialed', TX[0]); expect(await text()).toEqual({ from: TW[1] }); ev('message.sent', TW[1]); }
  expect(kept()).toEqual(['8045550999:telnyx 8045550200', '8045550999:twilio 8045550101']);
});
describe('nothing moves it', () => {
  beforeEach(async () => { await call(); });
  it('the daily cap', async () => { expect(await call({ used: async () => ({ '8045550101': 999 }), cap: 10 })).toEqual({ from: TW[1] }); });
  it('later events or another sender', async () => { ev('message.sent', TW[0]); expect(await text({ wanted: TW[0] })).toEqual({ from: TW[1] }); });
  it('the number leaving Dispatch: held, not replaced', async () => { for (const f of [call, text]) expect(await f({ pool: [TW[0]] })).toEqual({ held: expect.stringContaining('(804) 555-0101') }); expect(kept()).toEqual(['8045550999:twilio 8045550101']); });
});
describe('contacts from before', () => {
  it('the latest number they know on that carrier is kept', async () => { ev('call.dialed', TW[1]); ev('message.received', TW[0]); ev('call.dialed', TX[1]); expect(await text()).toEqual({ from: TW[0] }); expect(await txCall()).toEqual({ from: TX[1] }); });
  it('a long history is read to the end', async () => { ev('call.dialed', TW[0]); for (let i = 0; i < 1200; i++) ev('message.received', GONE); expect(await call()).toEqual({ from: TW[0] }); });
  it.each(['call.dialed', 'message.sent', 'message.received'])('the only number they know has left (%s): held, nothing kept (Codex D4)', async t => {
    ev(t, GONE); for (const f of [call, text, () => text({ wanted: TW[0] })]) expect(await f()).toEqual({ held: expect.stringContaining('(202) 555-0111') }); expect(kept()).toEqual([]);
  });
  it('the same on Telnyx; their Twilio texts go on', async () => { ev('call.dialed', GONE, { carrier: 'telnyx' }); expect(await txCall()).toHaveProperty('held'); expect(await text()).toEqual({ from: TW[1] }); });
  it('a number that is on the other carrier now hasn\'t left, even if the old record doesn\'t say Telnyx', async () => { ev('call.dialed', TX[0], { carrier: undefined }); expect(await text()).toEqual({ from: TW[1] }); });
  it('a number they only know from Quo was never Dispatch\'s', async () => {
    ev('message.received', GONE, { source: undefined, apiVersion: 'v3', data: { object: { object: 'message', to: GONE } } }); expect(await text()).toEqual({ from: TW[1] });
  });
});
describe('when something can\'t be read, it is held and nothing is kept', () => {
  it.each(['kv', 'quo_events'] as const)('%s is down', async t => { st.down = t; for (const f of [call, text, txCall]) expect(await f()).toEqual({ held: LINE_UNSURE }); expect(kept()).toEqual([]); });
  it('the numbers can\'t be read', async () => { ev('call.dialed', GONE); for (const o of [{ pool: null }, { elsewhere: async () => { throw new Error('busy'); } }]) expect(await call(o)).toEqual({ held: LINE_UNSURE }); expect(kept()).toEqual([]); });
  it('a slow database', async () => { expect(await lineFor(db, THEM, { carrier: 'twilio', pool: TW, use: 'call', elsewhere: async () => TX, used: () => new Promise(() => {}) }, 30)).toEqual({ held: LINE_UNSURE }); });
  it('a first number that may not text, or an asked-for one that isn\'t ours', async () => {
    for (const no of [false, null]) expect(await text({ canText: async () => no })).toHaveProperty('held');
    expect(await text({ wanted: GONE })).toHaveProperty('held'); expect(await text({ pool: [] })).toHaveProperty('held'); expect(kept()).toEqual([]);
  });
});
