// D9: Spotter's client questions are checked on the server, before any client data is read.
import { it, expect, vi, beforeEach } from 'vitest';
import { POST as coachAsk } from '../app/api/coach/ask/route';
import { POST as arcAsk } from '../app/api/arc/ask/route';
const state = vi.hoisted(() => ({ actor: { role: 'manager', agentId: 'vic' } as { role: string; agentId: string }, from: vi.fn() }));
vi.mock('../src/live/server', () => ({
  adminDb: () => ({ from: state.from }),
  whoIsCalling: async () => state.actor,
  teamSettings: async () => ({ agents: [{ id: 'boss', role: 'admin', leadId: null, active: true }, { id: 'vic', role: 'manager', leadId: 'boss', active: true },
    { id: 'ann', role: 'agent', leadId: 'vic', active: true }, { id: 'cal', role: 'agent', leadId: 'boss', active: true }] }),
}));
const req = (body: object) => new Request('https://example.invalid', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test'; state.from.mockReset(); });

it('refuses a manager asking about a client of an agent outside their tree, before reading anything', async () => {
  state.actor = { role: 'manager', agentId: 'vic' };
  expect((await coachAsk(req({ agent: 'cal', q: "What's Maria's draft date?" }))).status).toBe(403);
  expect((await coachAsk(req({ agent: 'boss', q: "What's Maria's draft date?" }))).status).toBe(403);
  expect((await arcAsk(req({ q: 'Will she be trialed?', about: { agent: 'cal', contactId: 'x', text: '' } }))).status).toBe(403);
  expect(state.from).not.toHaveBeenCalled();
});

it('refuses an agent asking about anyone else, before reading anything', async () => {
  state.actor = { role: 'agent', agentId: 'ann' };
  expect((await coachAsk(req({ agent: 'vic', q: "What's Maria's draft date?" }))).status).toBe(403);
  expect((await arcAsk(req({ q: 'Will she be trialed?', about: { agent: 'vic', contactId: 'x', text: '' } }))).status).toBe(403);
  expect(state.from).not.toHaveBeenCalled();
});

it('lets a manager ask about an agent in their tree (gets past the check)', async () => {
  state.actor = { role: 'manager', agentId: 'vic' };
  const q = { like: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    then: (ok: (v: unknown) => void) => ok({ data: [], error: null }) };
  state.from.mockReturnValue(q);
  const r = await coachAsk(req({ agent: 'ann', q: "What's Maria's draft date?" }));
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ noContact: true });
});
