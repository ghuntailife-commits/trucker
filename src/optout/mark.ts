// A Do Not Call mark an agent can still fix (George, 2027-01-01: "maintain their DNC for a couple of days to fix it").
// The contact stays on the agent's own list for 3 days with calls and texts blocked. In that time whoever marked it can say
// it was a mistake; after that it goes to the library and only George can clear it. Pure, tested in test/dncLift.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import { tagKind } from '../rules/tags';
import { addNote } from '../rules/engine';
import { DAY_MS, md } from '../rules/time';
import { optedOut } from './optOut';

export const DNC_DAYS = 3;
export const DNC_HOLD_MS = DNC_DAYS * DAY_MS;

/** Remembers who put a contact on Do Not Call, when, and what the mark replaced (the tag, the appointment). */
export function markDnc(before: Contact | undefined, after: Contact, at: number, by: string): Contact {
  if (!before || optedOut(before) || !optedOut(after)) return after;
  const { tag, callAt, status, phone, callbackTries, noShowTries, followUpTries } = before;
  return { ...after, dncMark: { at, by, was: { tag, callAt, status, phone, callbackTries, noShowTries, ...(followUpTries != null ? { followUpTries } : {}) } } };
}

/** When the contact went on Do Not Call; null when that was before Dispatch kept it. */
export const dncSince = (c: Contact): number | null => c.dncMark?.at ?? c.optOut?.at ?? null;
/** Still in the days it stays on the agent's list. */
export const inDncHold = (c: Contact, now: number) => optedOut(c) && !!c.dncMark && now - c.dncMark.at < DNC_HOLD_MS;
/** George always; anyone else only their own mark, in its first 3 days. */
export const mayLift = (c: Contact, me: { id: string; admin: boolean }, now: number) =>
  optedOut(c) && (me.admin || (inDncHold(c, now) && c.dncMark!.by === me.id));

/** The contact with the mark taken off: the result and appointment it had before come back, and every note stays. */
export function liftDnc(c: Contact, o: { at: number; tz: string; byName: string; reason: string }): Contact {
  if (!optedOut(c)) return c;
  const { dncMark, optOut: _gone, ...rest } = c;
  const line = `${md(o.at, o.tz)}: Taken off Do Not Call by ${o.byName}: ${o.reason.replace(/\s*\|\s*/g, ' / ').trim()}`;
  const x: Contact = { ...rest, notes: addNote(c.notes, line) };
  if (tagKind(c.tag) !== 'dnc') return x;   // it has had a newer result since
  const { phone, ...was } = dncMark?.was ?? { phone: '', tag: '', callAt: null, status: '' as const, callbackTries: 0, noShowTries: 0 };
  return { ...x, ...was, status: phone === c.phone ? was.status : '' };
}

/** The history line for it. The mark's own line stays, so without this an import would still read the number as Do Not Call. */
export const OFF_DNC = 'Off Do Not Call';
export const offEvent = (c: Contact, at: number): LogEvent => ({ at, contactId: c.id, list: c.list, first: c.first, last: c.last, phone: c.phone, kind: 'Note', count: 0, tag: OFF_DNC, dials: c.dials });
