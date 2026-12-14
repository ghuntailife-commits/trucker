// Agent sign-up (George, 2026-12-14): a new agent signs in (Google or email link), fills in who they are, their
// licensed states and who they're under, and waits. George approves in Dispatch (Settings > Agents) or from the
// email Dispatch sends him. Approving puts them on the team with Dispatch calling on (through the team's carrier,
// Telnyx). Requests are kept in kv 'dispatch-signups', one part per sign-in user id. Pure parts here.
import type { AgentSetting } from '../team/agents';
import { parseState } from '../contacts/states';

export const SIGNUPS_KEY = 'dispatch-signups';
export interface Signup {
  uid: string; email: string; name: string; phone: string; states: string[]; lead: string; team: 'Direct' | 'Greater';
  at: number; status: 'pending' | 'approved' | 'declined'; agentId?: string; doneAt?: number; doneBy?: string; note?: string;
}

/** The form's fields, cleaned. Returns an error to show, or the request. */
export function cleanSignup(b: Record<string, unknown>, uid: string, email: string, leads: string[], now: number): Signup | { error: string } {
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (name.split(' ').length < 2) return { error: 'Type your first and last name.' };
  const phone = String(b.phone ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (phone.length !== 10) return { error: 'Type your cell number (10 digits).' };
  const states = [...new Set((Array.isArray(b.states) ? b.states : String(b.states ?? '').split(/[,\s]+/)).map(s => parseState(String(s))?.name).filter((x): x is string => !!x))];
  if (!states.length) return { error: 'Pick at least one state you are licensed in.' };
  // who they're under is set by whoever approves (George, 2026-12-14: agents don't pick it); George by default
  const lead = leads.includes(String(b.lead)) ? String(b.lead) : 'george';
  const team = b.team === 'Greater' ? 'Greater' : 'Direct';
  return { uid, email: email.toLowerCase(), name, phone, states, lead, team, at: now, status: 'pending' };
}

/** A short id from the first name that isn't taken yet: "jovanni", then "jovanni2". */
export function newAgentId(name: string, taken: string[]): string {
  const base = name.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'agent';
  let id = base.length > 1 ? base : `${base}agent`, n = 2;
  while (taken.includes(id)) id = `${base}${n++}`;
  return id;
}

/** The new agent's team settings: Dispatch calling on, through Telnyx (George: new agents start on Telnyx). */
export const agentFor = (s: Signup, id: string): AgentSetting => ({
  id, name: s.name.split(' ')[0] + (s.name.split(' ')[1] ? ` ${s.name.split(' ')[1][0]}.` : ''), team: s.team, role: 'agent', leadId: s.lead,
  states: s.states, goal: 10000, quo: false, quoNumber: '', coaching: true, active: true, twilio: true, carrier: 'telnyx',
});

