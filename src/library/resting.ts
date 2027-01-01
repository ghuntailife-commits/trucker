// Resting contacts go back to the contact library (George, 2026-12-04: "when leads go to resting on an agents list,
// move them back to the contact library in a resting tab"). On the agent's own screen, a contact the agent rested
// (Rest 75 days), one that is worn out (14+ dials, nobody ever reached), or one left untouched (over 8 dials, not dialed
// in 14 days, nothing open) leaves their list with its notes and history
// and lands on the library's Resting tab until its date; then it is open again to hand to someone new.
// Pure; tested in test/resting.test.ts.
import type { Contact } from '../rules/types';
import { saidNotInterested, tagKind } from '../rules/tags';
import { DAY_MS } from '../rules/time';
import { optedOut } from '../optout/optOut';
import { inDncHold } from '../optout/mark';

export const REST_RULES = { worn: true, days: 75, wornDials: 14, idleDials: 9, idleDays: 14, noShowTries: 5 };   // George 2026-12-04: worn out after 14 dials
/** Wait this long after the last dial, so Undo on the agent's screen still works before it leaves. */
export const SETTLE_MS = 10 * 60_000;

export type RestWhy = 'rested' | 'worn' | 'idle' | 'noshow' | 'notint' | 'dnc';
const hasNumber = (c: Contact) => !!(c.phone?.trim() || c.backup?.trim());

/** Why this contact should go back to rest in the library now, or null. */
export function restWhy(c: Contact, now: number, rules = REST_RULES): RestWhy | null {
  if (c.list === 'Hardcards') return null;                        // George's referral cards stay with the agent
  if (c.list === 'POS') return null;                              // POS policyholders are the agent's own clients: never to the library
  if (c.lastDialed != null && now - c.lastDialed < SETTLE_MS) return null;
  // George 2026-12-21: Not interested leaves (Hung up stays), and Do not call goes back for a DNC check (not blocked for
  // good: it may be a wrong number or a mix-up; George clears it in the library before anyone gets it again).
  if (saidNotInterested(c.tag)) return 'notint';
  // George 2027-01-01: it stays with the agent for 3 days first, so whoever marked it can fix a mistake
  if (optedOut(c)) return inDncHold(c, now) ? null : 'dnc';
  if (c.holdKind === 'rest' && c.holdUntil != null && c.holdUntil > now) return 'rested';
  if (c.holdKind === 'pause' && c.holdUntil != null && c.holdUntil > now) return null;
  const k = tagKind(c.tag);
  if (rules.worn && k === 'none' && hasNumber(c) && c.dials >= rules.wornDials) return 'worn';
  // George 2026-12-04: over 8 dials, left untouched, and nothing open (no sale, follow-up, callback, appointment...)
  const touched = Math.max(c.lastDialed ?? 0, c.addedAt ?? 0);
  if ((k === 'none' || k === 'notInterested') && c.lastDialed != null && c.dials >= rules.idleDials && now - touched >= rules.idleDays * DAY_MS
    && !(c.callAt != null && c.callAt > now)) return 'idle';
  // George 2026-12-04: a no-show after 5 tries, or not contacted in 14 days (since the missed appointment or the last
  // try). Presented, sold and follow-ups always stay with the agent.
  if (k === 'noshow') {
    const last = Math.max(c.lastDialed ?? 0, c.callAt ?? 0, c.addedAt ?? 0);
    if (c.noShowTries >= rules.noShowTries || (last > 0 && now - last >= rules.idleDays * DAY_MS)) return 'noshow';
  }
  return null;
}

/** Until when it rests in the library: the agent's own rest date, or the rule's days from now. */
export function restUntil(c: Contact, why: RestWhy, now: number, rules = REST_RULES): number {
  return why === 'rested' && c.holdUntil != null ? c.holdUntil : now + rules.days * DAY_MS;
}
export const REST_REASON: Record<RestWhy, string> = { notint: 'Not interested', dnc: 'Do not call: waiting for a DNC check', noshow: 'No-show: 5 tries or 14 days without contact', rested: 'Rested by the agent', worn: 'Worn out: 14+ dials, nobody reached', idle: 'Untouched: over 8 dials and not dialed in 14 days' };

/** The contacts to send back now, with their rest date. */
export function toRest(contacts: Contact[], now: number, rules = REST_RULES): { c: Contact; why: RestWhy; until: number }[] {
  return contacts.flatMap(c => { const why = restWhy(c, now, rules); return why ? [{ c, why, until: restUntil(c, why, now, rules) }] : []; });
}

/** A library contact still resting. */
/** Came back marked Do not call and not cleared yet: nobody gets it until George clears it (George, 2026-12-21). */
export const needsDncCheck = (c: { dncCheck?: boolean; givenTo?: string }) => !c.givenTo && !!c.dncCheck;
export const isResting = (c: { restUntil?: number | null; givenTo?: string }, now: number) => !c.givenTo && c.restUntil != null && c.restUntil > now;
/** A contact that came back to the library from an agent (handed back, worn out, untouched, or the agent left) and
 *  isn't out again. It stays in Aged even after its rest date (George, 2026-12-21: anything that comes back is Aged). */
export const isAged = (c: { restUntil?: number | null; givenTo?: string; history?: unknown }, now: number) =>
  !c.givenTo && (!!c.history || isResting(c, now));
