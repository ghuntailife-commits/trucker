import { beforeEach, describe, expect, it, vi } from 'vitest';

// The places a call is placed ask first (George, 2026-12-22). Twilio and the database are stand-ins; nothing is dialed.
const s = vi.hoisted(() => ({ off: false as boolean | 'down', placed: [] as string[] }));
const chain: unknown = new Proxy(() => chain, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) : () => chain) });
vi.mock('../src/live/server', () => ({ adminDb: () => ({ from: () => chain }), teamSettings: async () => ({ agents: [{ id: 'a', twilio: true }] }),
  whoIsCalling: async (_db: unknown, auth: string | null) => (auth ? { agentId: 'a', role: 'agent' } : { error: 'No sign-in' }) }));
vi.mock('../src/twilio/server', async orig => ({ ...await orig<object>(), readTwilio: async (r: Request) => ({ p: Object.fromEntries(new URLSearchParams(await r.text())), base: 'https://x' }),
  teamTwilioNumbers: () => ['+13055550000'], dialsToday: async () => ({}), lastFromFor: async () => null, readCell: async () => ({ on: true, cell: '3055550001', ready: true }),
  publicUrl: () => ({ base: 'https://x' }), twilioApi: async (p: string) => { s.placed.push(p); return { sid: 'CA1' }; } }));
vi.mock('../src/twilio/cell', async orig => ({ ...await orig<object>(), cellReady: () => true }));
vi.mock('../src/optout/server', () => ({ isOptedOut: async () => { if (s.off === 'down') throw new Error('down'); return s.off; }, addOptOuts: vi.fn(), recheckOptOuts: vi.fn(), blockedAmong: async (_d: unknown, n: string[]) => n.filter(x => x === '3055550101') }));

const dial = async () => (await (await import('../app/api/twilio/voice/route')).POST(new Request('https://x', { method: 'POST', body: 'From=client:a&To=%2B13055550101&CallSid=CA9' }))).text();
const post = (body: object, auth = 'Bearer t') => new Request('https://x', { method: 'POST', body: JSON.stringify(body), headers: auth ? { authorization: auth } : {} });

describe('a call to a number on Do Not Call is refused on the server', () => {
  beforeEach(() => { s.off = false; s.placed = []; });
  it('from the computer', async () => {
    expect(await dial()).toMatch(/<Dial/);
    s.off = true;
    const x = await dial();
    expect(x).toMatch(/on Do Not Call/); expect(x).not.toMatch(/<Dial/);
  });
  it('a database that does not answer never stops everyone’s calls', async () => {
    s.off = 'down';
    expect(await dial()).toMatch(/<Dial/);
  });
  it('through the agent’s cell', async () => {
    const { POST } = await import('../app/api/twilio/bridge/route');
    s.off = true;
    expect((await POST(post({ to: '3055550101' }))).status).toBe(400);
    expect(s.placed).toEqual([]);
    s.off = false;
    await POST(post({ to: '3055550101' }));
    expect(s.placed).toEqual(['/Calls.json']);
  });
  it('the check needs a sign-in and answers with numbers only', async () => {
    const { POST } = await import('../app/api/optout/route');
    expect((await POST(post({ check: [] }, ''))).status).toBe(401);
    expect(await (await POST(post({ check: ['3055550101', '3055550102'] }))).json()).toEqual({ blocked: ['3055550101'] });
  });
});
