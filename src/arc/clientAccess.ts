// Whose clients a person may ask Spotter about (George, 2026-12-23, D9): "Restrict Victor's client-specific Spotter
// access to his own authorized clients and those of agents he is authorized to lead. Enforce this server-side."
// The admin: anyone's. A manager: their own and everyone under them in the leadership tree (leadId, any depth).
// Everyone else: their own only (unchanged). Pure, tested in test/clientAccess.test.ts.
import { descendants, type AgentSetting } from '../team/agents';

/** 'all' for the admin, otherwise the agent ids whose clients this person may ask about. */
export function clientScope(me: { agentId: string; role: string }, agents: AgentSetting[]): 'all' | string[] {
  if (me.role === 'admin') return 'all';
  if (me.role !== 'manager') return [me.agentId];
  const under = descendants(agents, me.agentId).filter(a => a.active !== false && !a.removedAt && a.role !== 'admin').map(a => a.id);
  return [me.agentId, ...under];
}

/** May this person ask about `agent`'s clients? */
export const mayAskAbout = (scope: 'all' | string[], agent: string) => scope === 'all' || scope.includes(agent);
