import { beforeEach, describe, expect, it, vi } from 'vitest';

// The places a call is placed ask first (George, 2026-12-22). Twilio and the database are stand-ins; nothing is dialed.
const s = vi.hoisted(() => ({ off: false as boolean | 'down', placed: [] as string[], later: [] as (() => unknown)[] }));
const chain: unknown = new Proxy(() => chain, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) : () => chain) });
vi.mock('../src/live/server', () => ({ adminDb: () => ({ from: () => chain }), teamSettings: async () => ({ agents: [{ id: 'a', twilio: true }] }),
  whoIsCalling: async (_db: unknown, auth: string | null) => (auth ? { agentId: 'a', role: 'agent' } : { error: 'No sign-in' }) }));
vi.mock('../src/twilio/server', async orig => ({ ...await orig<object>(), readTwilio: async (r: Request) => ({ p: Object.fromEntries(new URLSearchParams(await r.text())), q: new URL(r.url).searchParams, base: 'https://x' }),
  teamTwilioNumbers: () => ['+13055550000'], dialsToday: async () => ({}), lastFromFor: async () => null, readCell: async () => ({ on: true, cell: '3055550001', ready: true }),
  publicUrl: () => ({ base: 'https://x' }), twilioApi: async (p: string) => { s.placed.push(p); return { sid: 'CA1' }; } }));
vi.mock('../src/telnyx/server', async orig => ({ ...await orig<object>(), validTelnyx: async () => true, readSetup: async () => ({ browserId: 'br', appId: 'ap', numbers: ['+13055550000'] }),
  callAction: async (_id: string, action: string) => { s.placed.push(action); return {}; } }));
vi.mock('../src/twilio/cell', async orig => ({ ...await orig<object>(), cellReady: () => true }));
vi.mock('next/server', async orig => ({ ...await orig<object>(), after: (f: () => unknown) => { s.later.push(f); } }));
vi.mock('../src/optout/server', async orig => ({ REFUSED: (await orig<typeof import('../src/optout/server')>()).REFUSED, prepareLater: async () => {}, checkCall: async () => (s.off === 'down' ? 'unknown' : s.off ? 'blocked' : 'ok'), addOptOuts: vi.fn(), recheckOptOuts: vi.fn(), liftOptOut: vi.fn(async () => ({ still: [] })), reviewOptOuts: vi.fn(), blockedAmong: async (_d: unknown, n: string[]) => n.filter(x => x === '3055550101') }));

const dial = async () => (await (await import('../app/api/twilio/voice/route')).POST(new Request('https://x', { method: 'POST', body: 'From=client:a&To=%2B13055550101&CallSid=CA9' }))).text();
const post = (body: object, auth = 'Bearer t') => new Request('https://x', { method: 'POST', body: JSON.stringify(body), headers: auth ? { authorization: auth } : {} });

describe('a call to a number on Do Not Call is refused on the server', () => {
  beforeEach(() => { s.off = false; s.placed = []; s.later = []; });
  it('from the computer', async () => {
    expect(await dial()).toMatch(/<Dial/);
    s.off = true;
    const x = await dial();
    expect(x).toMatch(/on Do Not Call/); expect(x).not.toMatch(/<Dial/);
  });
  it('when it can’t be checked, nothing is dialed and the caller hears why', async () => {
    s.off = 'down';
    const x = await dial();
    expect(x).toMatch(/could not check Do Not Call.*try again/); expect(x).not.toMatch(/<Dial/);
  });
  it('through the agent’s cell', async () => {
    const { POST } = await import('../app/api/twilio/bridge/route');
    s.off = true;
    expect((await POST(post({ to: '3055550101' }))).status).toBe(400);
    expect(s.placed).toEqual([]);
    s.off = 'down';
    const r = await POST(post({ to: '3055550101' }));
    expect(s.later).toHaveLength(1);
    expect([r.status, (await r.json()).error]).toEqual([503, expect.stringMatching(/could not check/)]);
    expect(s.placed).toEqual([]);
    s.off = false;
    await POST(post({ to: '3055550101' }));
    expect(s.placed).toEqual(['/Calls.json']);
  });
  it('asks again after the agent’s cell answers, before the contact is dialed', async () => {
    const { POST } = await import('../app/api/twilio/bridge-twiml/route');
    const go = async () => (await POST(new Request('https://x/api/twilio/bridge-twiml?a=a&p=3055550101&f=3055550000', { method: 'POST', body: '' }))).text();
    expect(await go()).toMatch(/3055550101/);
    for (const off of [true, 'down'] as const) { s.off = off; expect(await go()).not.toMatch(/<Dial/); }
  });
  it('on the backup carrier: hung up before the contact is dialed, and nothing said to a caller coming in changes', async () => {
    vi.stubEnv('TELNYX_API_KEY', 'k'); vi.stubEnv('TELNYX_PUBLIC_KEY', 'p');
    const { POST } = await import('../app/api/telnyx/events/route');
    const go = async () => { s.placed = []; await POST(post({ data: { event_type: 'call.initiated', payload: { call_control_id: 'c1', connection_id: 'br', state: 'parked', to: '+13055550101', client_state: Buffer.from('{"a":"a"}').toString('base64') } } })); return s.placed; };
    expect(await go()).toContain('transfer');
    for (const off of [true, 'down'] as const) { s.off = off; expect(await go()).toEqual(['hangup']); }
    vi.unstubAllEnvs();
  });
  it('someone calling in still rings, listed or not, checked or not', async () => {
    const { POST } = await import('../app/api/twilio/voice/route');
    const ring = async () => (await POST(new Request('https://x', { method: 'POST', body: 'From=%2B13055550101&To=%2B13055550000&CallSid=CA8' }))).text();
    const before = await ring();
    expect(before).not.toMatch(/Do Not Call/);
    for (const off of [true, 'down'] as const) { s.off = off; expect(await ring()).toBe(before); }
  });
  it('the screen’s own check says ok, blocked or unknown, and starts the list when there is none', async () => {
    const { POST } = await import('../app/api/optout/route');
    const ask = async () => (await POST(post({ call: '3055550101' }))).json();
    expect(await ask()).toEqual({ call: 'ok' });
    s.off = true; expect(await ask()).toEqual({ call: 'blocked' }); expect(s.later).toHaveLength(0);
    s.off = 'down'; expect(await ask()).toEqual({ call: 'unknown' }); expect(s.later).toHaveLength(1);
  });
  it('the check needs a sign-in and answers with numbers only', async () => {
    const { POST } = await import('../app/api/optout/route');
    expect((await POST(post({ check: [] }, ''))).status).toBe(401);
    expect(await (await POST(post({ check: ['3055550101', '3055550102'] }))).json()).toEqual({ blocked: ['3055550101'] });
  });
});

describe('taking a contact off Do Not Call', () => {
  const ask = async (b: object) => { const { POST } = await import('../app/api/optout/route'); return (await POST(post(b))).status; };
  it('needs a reason, and an agent can only ask about their own list', async () => {
    const { liftOptOut } = await import('../src/optout/server');
    expect(await ask({ lift: { agent: 'a', contactId: 'c1', reason: '  ' } })).toBe(400);
    expect(await ask({ lift: { agent: 'b', contactId: 'c1', reason: 'slip' } })).toBe(403);
    expect(liftOptOut).not.toHaveBeenCalled();
    expect(await ask({ lift: { agent: 'a', contactId: 'c1', reason: 'slip' } })).toBe(200);
    expect(liftOptOut).toHaveBeenCalledWith(expect.anything(), { agent: 'a', contactId: 'c1', reason: 'slip' }, { by: 'a', byName: 'a', admin: false });
  });
  it('the list of everyone on it is George’s only', async () => expect(await ask({ review: true })).toBe(403));
});
