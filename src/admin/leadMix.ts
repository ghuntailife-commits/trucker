// Agents' lists at a glance (George, 2026-12-03): for each agent, how much of their list is fresh, being worked, worn
// out, resting, missing a number or closed, how fast they use fresh contacts, and flags for who needs what (more
// contacts, numbers found, a nudge). Pure; tested in test/leadMix.test.ts.
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';

const DAY = 86_400_000;
export const WORN_DIALS = 14;  // untagged and dialed this many times: nobody has answered

export type Flag = 'needs' | 'numbers' | 'worn' | 'idle';
export const FLAG_LABEL: Record<Flag, string> = { needs: 'Needs contacts', numbers: 'Needs numbers', worn: 'Mostly worn', idle: 'Not dialing' };
export const FLAG_TONE: Record<Flag, string> = { needs: 'red', numbers: 'amber', worn: 'amber', idle: 'grey' };

export interface Mix {
  total: number;
  fresh: number;        // never dialed, has a number
  working: number;      // dialed 1 to 7 times, nobody reached yet (no result)
  worn: number;         // dialed WORN_DIALS+ times, nobody reached
  resting: number;      // paused by the agent or both numbers tried (back later)
  noNumber: number;     // no phone and no backup, still open
  callbacks: number;    // callbacks, follow-ups, no-shows, booked: live conversations
  notInterested: number;
  dead: number;         // bad number or do not call
  won: number;          // sold, presented, called into
  dialedWeek: number;   // contacts dialed in the last 7 days
  newPerDay: number;    // fresh contacts started per day, last 7 days
  daysLeft: number | null;   // fresh / newPerDay
  byDials: number[];    // index 0..WORN_DIALS = dials (the last = that many or more), untagged with a number only
  states: { state: string; fresh: number; working: number; worn: number; noNumber: number }[];
  flags: Flag[];
}

const hasNumber = (c: Contact) => !!(c.phone?.trim() || c.backup?.trim());

export function leadMix(contacts: Contact[], now: number): Mix {
  const m: Mix = { total: 0, fresh: 0, working: 0, worn: 0, resting: 0, noNumber: 0, callbacks: 0, notInterested: 0, dead: 0, won: 0,
    dialedWeek: 0, newPerDay: 0, daysLeft: null, byDials: Array(WORN_DIALS + 1).fill(0), states: [], flags: [] };
  const st = new Map<string, Mix['states'][number]>();
  let started = 0;
  for (const c of contacts) {
    m.total++;
    const k = tagKind(c.tag);
    const s = st.get(c.state || '—') ?? { state: c.state || '—', fresh: 0, working: 0, worn: 0, noNumber: 0 };
    st.set(s.state, s);
    if (c.lastDialed != null && c.lastDialed > now - 7 * DAY) m.dialedWeek++;
    if (c.dials >= 1 && c.dials <= 2 && c.lastDialed != null && c.lastDialed > now - 7 * DAY && k === 'none') started++;
    if (k === 'sold' || k === 'presented' || k === 'calledInto') { m.won++; continue; }
    if (k === 'bad' || k === 'dnc' || k === 'given') { m.dead++; continue; }
    if (k === 'notInterested') { m.notInterested++; continue; }
    if (k === 'callback' || k === 'noshow' || k === 'scheduled') { m.callbacks++; continue; }
    if (!hasNumber(c)) { m.noNumber++; s.noNumber++; continue; }
    if (c.holdUntil != null && c.holdUntil > now) { m.resting++; continue; }
    m.byDials[Math.min(c.dials, WORN_DIALS)]++;
    if (c.dials === 0) { m.fresh++; s.fresh++; }
    else if (c.dials < WORN_DIALS) { m.working++; s.working++; }
    else { m.worn++; s.worn++; }
  }
  m.newPerDay = Math.round((started / 7) * 10) / 10;
  m.daysLeft = m.newPerDay > 0 ? Math.round(m.fresh / m.newPerDay) : null;
  m.states = [...st.values()].filter(s => s.fresh + s.working + s.worn + s.noNumber > 0).sort((a, b) => (b.fresh + b.working) - (a.fresh + a.working));
  const open = m.fresh + m.working + m.worn + m.noNumber;
  if ((m.daysLeft != null && m.daysLeft < 5) || (m.fresh < 25 && m.dialedWeek >= 20)) m.flags.push('needs');
  if (open > 0 && m.noNumber >= 20 && m.noNumber / open >= 0.25) m.flags.push('numbers');
  if (m.worn > 50 && m.worn > m.fresh + m.working) m.flags.push('worn');
  if (m.dialedWeek < 20 && m.fresh + m.working >= 50) m.flags.push('idle');
  return m;
}

/** Who needs attention first: flags, then fewest days of fresh left. */
export function byNeed<T extends { mix: Mix }>(rows: T[]): T[] {
  const w = (r: T) => (r.mix.flags.includes('needs') ? 0 : r.mix.flags.length ? 1 : 2);
  return [...rows].sort((a, b) => w(a) - w(b) || (a.mix.daysLeft ?? 9999) - (b.mix.daysLeft ?? 9999));
}
