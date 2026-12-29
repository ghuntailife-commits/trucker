// Which number and carrier a text really goes out on (George, 2026-12-29). Made-up numbers, nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TW = '+13295550100', TX = '+18045550200', THEM = '+18045550999';
const st = vi.hoisted(() => ({ rows: [] as { type: string; payload: unknown }[], fail: false, telnyx: [] as { path: string; body?: { from: string } }[], twilio: [] as string[] }));
vi.mock('../src/live/server', () => ({
  teamSettings: async () => ({ textCarrier: 'twilio', twilioNumbers: '+13295550100', agents: [{ id: 'ivan', twilioText: true }] }),
  adminDb: () => ({ from: () => {
    let types: string[] = [];
    const q: Record<string, unknown> = {};
    Object.assign(q, { select: () => q, order: () => q, limit: () => q, upsert: async () => ({ error: null }), in: (c: string, v: string[]) => { if (c === 'type') types = v; return q; },
      eq: (c: string, v: string) => { if (c === 'type') types = [v]; return q; },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(st.fail ? { data: null, error: { message: 'busy' } } : { data: st.rows.filter(r => types.includes(r.type)), error: null }).then(ok) });
    return q;
  } }),
}));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', () => ({
  readSetup: async () => ({ numbers: ['+18045550200'], msgProfileId: 'mp' }),
  telnyxApi: async (path: string, init?: { body?: { from: string } }) => { st.telnyx.push({ path, body: init?.body }); return path.startsWith('/10dlc') ? { assignmentStatus: 'ASSIGNED' } : { data: { id: 'tx1' } }; },
}));
import { sendText } from '../src/twilio/sendText';

const called = { type: 'call.dialed', payload: { from: TX } };
const got = (text: string, to = TX) => ({ type: 'message.received', payload: { data: { object: { text, to } } } });
const send = (via?: string) => sendText({ agentId: 'ivan', base: 'https://x', to: THEM, content: 'Hi', via });

beforeEach(() => {
  st.rows = []; st.fail = false; st.telnyx = []; st.twilio = [];
  vi.stubGlobal('fetch', async (u: string, i?: { body?: string }) => {
    if (u.endsWith('/Messages.json')) { st.twilio.push(new URLSearchParams(i?.body).get('From')!); return Response.json({ sid: 'SM1' }); }
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: [{ phone_number: TW }] });
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});
const viaTx = () => st.telnyx.filter(c => c.path === '/messages').map(c => c.body!.from);

describe('sendText keeps the number they know', () => {
  it('called from the 804 number → texts from the 804 number, not the 329 one', async () => {
    st.rows = [called];
    expect(await send()).toMatchObject({ ok: true, from: TX }); expect(viaTx()).toEqual([TX]); expect(st.twilio).toEqual([]);
  });
  it('they texted the 329 number → the reply comes from it', async () => {
    st.rows = [got('Who is this?', TW), called];
    expect(await send()).toMatchObject({ ok: true, from: TW }); expect(viaTx()).toEqual([]);
  });
  it('a STOP is honored on the other carrier too', async () => {
    st.rows = [called, got('STOP', TW)];
    expect(await send()).toMatchObject({ status: 403 }); expect(viaTx()).toEqual([]); expect(st.twilio).toEqual([]);
  });
  it('can\'t look it up: a typed text waits, a reminder still goes', async () => {
    st.fail = true;
    expect(await send()).toMatchObject({ status: 503 }); expect(st.twilio).toEqual([]);
    expect(await send('reminder')).toMatchObject({ ok: true, from: TW });
  });
  it('someone new gets the local match as before', async () => { expect(await send()).toMatchObject({ ok: true, from: TW }); });
});
