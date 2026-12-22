// Team calendar (George, 2026-12-01): the admin and team leads see their agents' booked appointments and callbacks
// on their own calendar, each agent in their own color. Only what the calendar needs leaves the server: name,
// company, kind and time. Pure, tested in test/calTeam.test.ts.
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';
import { holdMins } from './duration';

export interface TeamRow { a: string; id: string; n: string; co: string; k: 'appt' | 'callback'; at: number;
  /** minutes the booking holds (calendar engine 2026-12-21); missing from older servers = the kind's default */ m?: number }

/** One agent's booked appointments and callbacks between `from` and `to`. */
export function teamRows(agent: string, contacts: Pick<Contact, 'id' | 'first' | 'last' | 'company' | 'tag' | 'callAt' | 'callLen'>[], from: number, to: number): TeamRow[] {
  const out: TeamRow[] = [];
  for (const c of contacts) {
    if (c.callAt == null || c.callAt < from || c.callAt >= to) continue;
    const k = tagKind(c.tag);
    if (k !== 'scheduled' && k !== 'callback') continue;
    out.push({ a: agent, id: c.id, n: `${c.first ?? ''} ${c.last ?? ''}`.trim() || 'Contact', co: c.company ?? '', k: k === 'scheduled' ? 'appt' : 'callback', at: c.callAt, m: holdMins(c) });
  }
  return out.sort((x, y) => x.at - y.at);
}

/** Whose calendars a person may see: the admin and boss everyone, a lead their own agents, an agent nobody else. */
export function teamAllowed(me: { id: string; role: string }, agents: { id: string; leadId?: string | null; active?: boolean }[], asked: string[]): string[] {
  const ok = me.role === 'admin' || me.role === 'boss' ? agents.filter(a => a.active !== false).map(a => a.id)
    : me.role === 'lead' ? agents.filter(a => a.active !== false && a.leadId === me.id).map(a => a.id) : [];
  return asked.filter(id => ok.includes(id));
}
