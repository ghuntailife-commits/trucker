import { describe, expect, it } from 'vitest';
import { clientScope, mayAskAbout } from '../src/arc/clientAccess';
import type { AgentSetting } from '../src/team/agents';

const a = (id: string, role: AgentSetting['role'], leadId: string | null, extra: Partial<AgentSetting> = {}) => ({ id, name: id, team: 'Direct', role, leadId, goal: 0, active: true, ...extra }) as AgentSetting;
const team = [a('boss', 'admin', null), a('vic', 'manager', 'boss'), a('ann', 'agent', 'vic'), a('bob', 'agent', 'ann'), a('cal', 'agent', 'boss'),
  a('old', 'agent', 'vic', { active: false }), a('loop', 'agent', 'loop2'), a('loop2', 'agent', 'loop')];

describe('who a person may ask Spotter about (D9)', () => {
  it('lets the admin ask about anyone', () => {
    expect(clientScope({ agentId: 'boss', role: 'admin' }, team)).toBe('all');
  });
  it('limits a manager to their own clients and the agents under them, at any depth', () => {
    const s = clientScope({ agentId: 'vic', role: 'manager' }, team);
    expect(s).toEqual(['vic', 'ann', 'bob']);
    expect(mayAskAbout(s, 'bob')).toBe(true);
    expect(mayAskAbout(s, 'cal')).toBe(false);
    expect(mayAskAbout(s, 'boss')).toBe(false);
    expect(mayAskAbout(s, 'old')).toBe(false);
  });
  it('gives a manager with nobody under them only their own', () => {
    expect(clientScope({ agentId: 'cal', role: 'manager' }, team)).toEqual(['cal']);
  });
  it('keeps agents and leads to their own clients', () => {
    expect(clientScope({ agentId: 'ann', role: 'agent' }, team)).toEqual(['ann']);
    expect(clientScope({ agentId: 'ann', role: 'lead' }, team)).toEqual(['ann']);
  });
  it('survives a loop in the tree', () => {
    expect(clientScope({ agentId: 'loop', role: 'manager' }, team)).toEqual(['loop', 'loop2']);
  });
});
