import { it, expect, vi } from 'vitest';
import { POST } from '../app/api/coach/assignments/route';
import { createPlan } from '../src/coach/assignments';
const state = vi.hoisted(() => ({ actor: { role: 'agent', agentId: 'a' }, from: vi.fn() }));
vi.mock('../src/live/server', () => ({
  adminDb: () => ({ from: state.from }),
  whoIsCalling: async () => state.actor,
  teamSettings: async () => ({ agents: [{ id: 'a', active: true }] }),
}));
const call = (body: object) =>
  POST(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify(body) }));
it('blocks cross-agent reads, assignments and team listing before database access', async () => {
  for (const q of [
    { action: 'queue', agent: 'all' },
    { action: 'read', agent: 'b' },
    { action: 'create', agent: 'a' },
  ]) {
    expect((await call(q)).status).toBe(403);
  }
  expect(state.from).not.toHaveBeenCalled();
});
it('refuses a stale update after concurrent changes', async () => {
  const plan = createPlan(
    { agent: 'a', task: 'Practice', target: 2, due: '2026-12-23', stage: 'Opening' },
    Date.UTC(2026, 11, 23, 18),
    'demo',
  );
  const match = { id: plan.id, version: 1, agent: 'a', closed: false };
  const query = {
    select: vi.fn().mockReturnThis(),
    match: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValueOnce({ data: { plan } }).mockResolvedValueOnce({ data: null }),
  };
  state.from.mockReturnValue(query);
  expect((await call({ ...match, action: 'log' })).status).toBe(409);
  expect(query.match.mock.calls).toEqual([[match], [match]]);
});
