import { it, expect, vi, beforeEach } from 'vitest';
import { GET } from '../app/api/eapp/route';
import { pagesFor } from '../src/team/agents';

const state = vi.hoisted(() => ({ me: {} as object }));
vi.mock('../src/live/server', () => ({ adminDb: () => ({}), whoIsCalling: async () => state.me }));
const call = () => GET(new Request('https://example.invalid/api/eapp'));
beforeEach(() => { state.me = { error: 'No sign-in was sent with the request.' }; });

it('never gives the simulator to someone who is not signed in on the team', async () => {
  const r = await call();
  expect(r.status).toBe(401);
  expect(await r.text()).not.toContain('<html');
});
it('gives a signed-in agent the whole simulator, and nothing may keep a shared copy', async () => {
  state.me = { agentId: 'a', role: 'agent' };
  const r = await call();
  expect(r.status).toBe(200);
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  const html = await r.text();
  expect(html).toContain('PRACTICE');
  expect(html).not.toMatch(/<(script|link)[^>]+(src|href)=/);   // self-contained: nothing else to fetch
});
it('shows the page to the people who sell, right after Coaching', () => {
  for (const role of ['admin', 'lead', 'agent'] as const) { const p = pagesFor(role); expect(p[p.indexOf('coach') + 1]).toBe('training'); }
  expect(pagesFor('manager')).toContain('training');
  expect(pagesFor('boss')).not.toContain('training');
});
