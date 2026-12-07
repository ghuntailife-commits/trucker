// Dials made by earlier agents (George, 2026-12-07): "I want for him to see 0 dials, but I want Dispatch to know the
// running total between all agents". A contact moved to another agent starts fresh on that agent's list (0 dials, never
// dialed), and the earlier dials are kept out of sight in priorDials. Rest rules count the agent's own dials, so the new
// agent gets a full run; the running total goes with the contact back to the library (its history).
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';

/** Every dial this contact has had, across all agents. */
export const totalDials = (c: Pick<Contact, 'dials'> & { priorDials?: number }) => c.dials + (c.priorDials ?? 0);

/** The contact as the receiving agent gets it: their own dial count starts at 0. An untagged contact is fresh again; a
 *  tagged one (callback, follow-up…) keeps its last-dialed time so its timing still holds. */
export function startFresh(c: Contact): Contact {
  if (c.dials === 0) return c;
  const untagged = tagKind(c.tag) === 'none';
  return { ...c, priorDials: totalDials(c), dials: 0, callbackTries: 0, noShowTries: 0, followUpTries: 0, swapMemo: null, quoDialAt: null, callCovered: null,
    newNumberMark: null, ...(untagged ? { lastDialed: null } : {}) };
}

/** Contacts moved before this rule existed (Austin's to Adrian on 12/7): untagged, moved, and not dialed since the move. */
export function carryMoved(c: Contact): Contact {
  if (c.dials === 0 || tagKind(c.tag) !== 'none' || !c.addedAt || c.lastDialed == null || c.lastDialed >= c.addedAt) return c;
  if (!/(^|\| )\d{1,2}\/\d{1,2}: Moved from .+ to /.test(c.notes)) return c;
  return startFresh(c);
}
