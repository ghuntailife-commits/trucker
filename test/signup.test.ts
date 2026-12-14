import { describe, it, expect } from 'vitest';
import { cleanSignup, newAgentId, agentFor, approveKey, approveOk } from '../src/signup/signup';
import { keepNewAgents } from '../src/live/kvStore';

describe('agent sign-up', () => {
  const ok = { name: ' Pat  Testerman ', phone: '1 (555) 555-0199', states: 'tn, Florida, xx', lead: 'george', team: 'Greater' };
  it('cleans the form', () => {
    const s = cleanSignup(ok, 'u1', 'Pat@Example.com', ['george'], 5);
    expect('error' in s).toBe(false);
    if ('error' in s) return;
    expect(s).toMatchObject({ name: 'Pat Testerman', phone: '5555550199', states: ['Tennessee', 'Florida'], lead: 'george', team: 'Greater', email: 'pat@example.com', status: 'pending' });
  });
  it('refuses missing parts', () => {
    expect(cleanSignup({ ...ok, name: 'Pat' }, 'u', 'e@x.co', ['george'], 1)).toHaveProperty('error');
    expect(cleanSignup({ ...ok, phone: '123' }, 'u', 'e@x.co', ['george'], 1)).toHaveProperty('error');
    expect(cleanSignup({ ...ok, states: 'zz' }, 'u', 'e@x.co', ['george'], 1)).toHaveProperty('error');
    expect(cleanSignup({ ...ok, lead: undefined }, 'u', 'e@x.co', ['george'], 1)).toHaveProperty('lead', 'george');
  });
  it('makes a free id and a Telnyx-calling agent', () => {
    expect(newAgentId('Pat Testerman', ['pat', 'pat2'])).toBe('pat3');
    const s = cleanSignup(ok, 'u1', 'p@x.co', ['george'], 5);
    if ('error' in s) throw new Error();
    expect(agentFor(s, 'pat')).toMatchObject({ id: 'pat', name: 'Pat T.', twilio: true, carrier: 'telnyx', leadId: 'george', states: ['Tennessee', 'Florida'] });
  });
  it('checks the approve link', () => {
    process.env.SUPABASE_SECRET_KEY = 'test-secret';
    const exp = Math.floor(Date.now() / 1000) + 60;
    expect(approveOk('u1', exp, approveKey('u1', exp))).toBe(true);
    expect(approveOk('u2', exp, approveKey('u1', exp))).toBe(false);
    expect(approveOk('u1', 10, approveKey('u1', 10))).toBe(false);
  });
  it('keeps agents someone else added to the team settings', () => {
    const base = { agents: [{ id: 'a' }, { id: 'gone' }] }, mine = { agents: [{ id: 'a' }] }, theirs = { agents: [{ id: 'a' }, { id: 'gone' }, { id: 'new' }] };
    expect((keepNewAgents(base, mine, theirs) as typeof mine).agents.map(x => x.id)).toEqual(['a', 'new']);
    expect(keepNewAgents(base, mine, { agents: [{ id: 'a' }] })).toBe(mine);
  });
});
