// Asking Twilio to deliver a text again, with the real signature check (George, 2026-12-29, Priority 1 item 5). Twilio signs
// the address without its "#rc=5&rp=all" part. Mocked: what the live account does with it still needs an approved check.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { inLog, net, reset, t, THEM, twilioForm, twilioReq, w } from './textWorld';
vi.mock('../src/live/server', async () => (await import('./textWorld')).live);
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 'fictional-token' }) }));

const CLEAN = 'https://www.dispatchdialer.com/api/twilio/sms-in', HOOK = `${CLEAN}#rc=5&rp=all`;
const sign = (url: string, f: Record<string, string>, token = 'fictional-token') => createHmac('sha1', token).update(url + Object.keys(f).sort().map(k => k + f[k]).join('')).digest('base64');
let n = 0;
beforeEach(() => { vi.resetModules(); vi.useFakeTimers({ toFake: ['Date'], now: new Date(t(1)) }); reset(); vi.stubGlobal('fetch', net); vi.spyOn(console, 'error').mockImplementation(() => {}); });
const post = async (f: Record<string, string>, sig: string) => (await (await import('../app/api/twilio/sms-in/route')).POST(twilioReq(f, sig))).status;
const send = async (out = 'twilio') => { w.out = out; return (await import('../src/twilio/sendText')).sendText({ agentId: 'ann', to: THEM, content: 'Hi', key: `k${n++}` }); };

it('a signature over the address without the retry part is accepted; any other is refused and nothing is kept', async () => {
  const f = twilioForm('SM1', 'STOP', 1), before = w.kv.length;
  for (const bad of ['', 'nonsense', sign(HOOK, f), sign(CLEAN, f, 'other-token'), sign(CLEAN, { ...f, Body: 'START' })]) expect(await post(f, bad)).toBe(403);
  expect(w.events).toEqual([]); expect(w.kv).toHaveLength(before);
  expect(await post(f, sign(CLEAN, f))).toBe(200); expect(w.events).toHaveLength(1);
});
it('503, then the same signed text again: saved once, blocked, and more repeats change nothing', async () => {
  const f = twilioForm('SM1', 'STOP', 1), sig = sign(CLEAN, f); inLog('SM1', 'STOP', t(1));
  w.down = ['kv', 'quo_events']; expect(await post(f, sig)).toBe(503); w.down = [];
  for (let i = 0; i < 3; i++) expect(await post(f, sig)).toBe(200);
  expect(w.events).toHaveLength(1); expect(await send()).toMatchObject({ refused: 'stop' }); expect(w.posts).toEqual([]);
});
it('Twilio refuses the setting: nothing is sent; the next try sets it, and it is then left alone for 10 minutes', async () => {
  w.refuseSetup = true; expect(await send()).toMatchObject({ error: 'Invalid InboundRequestUrl' }); expect(w.posts).toEqual([]);
  w.refuseSetup = false; expect(await send()).toMatchObject({ ok: true });
  expect(w.setups).toEqual([{ InboundRequestUrl: HOOK, InboundMethod: 'POST', UseInboundWebhookOnNumber: 'false' }]);
  const looks = () => w.asked.filter(u => u.includes('/Services?')).length, was = looks();
  await send(); expect(looks()).toBe(was);
  vi.setSystemTime(new Date(t(12))); await send(); expect(looks()).toBe(was + 1); expect(w.setups).toHaveLength(1);
  vi.resetModules(); await send(); expect(w.setups).toHaveLength(1);   // a new server looks, and finds it right
});
it('KNOWN LIMIT: until the first text through Twilio nothing sets it, and a Telnyx text doesn\'t', async () => {
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  expect(await send('telnyx')).toMatchObject({ ok: true }); expect(w.setups).toEqual([]); expect(w.service.inbound_request_url).toBe('https://x/api/twilio/sms-in');
});
it('a text sent from a scheduled run, on the deployment\'s own address, leaves replies and reports on the public address (lost replies, 2026-12-30)', async () => {
  w.service.inbound_request_url = 'https://dispatch-abc123-team.vercel.app/api/twilio/sms-in#rc=5&rp=all';
  expect(await send()).toMatchObject({ ok: true });
  expect(w.setups.map(s => s.InboundRequestUrl)).toEqual([HOOK]); expect(w.service.inbound_request_url).toBe(HOOK);
  for (const f of ['app/api/cron/reminders/route.ts', 'app/api/reminders/now/route.ts', 'app/api/twilio/sms/route.ts', 'app/api/mcp/[key]/route.ts', 'src/reminders/run.ts', 'src/twilio/sendText.ts'])
    expect(readFileSync(f, 'utf8'), f).not.toMatch(/publicUrl|\bo\.base\b/);
});
