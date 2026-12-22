// Calendar engine (2026-12-21): moving and resizing a booked appointment or callback. Pure, tested in
// test/calendarEngine.test.ts. The dialer store wraps it in one Undo step (useDialer.book).
//
// - The contact is read as it is when the change lands, and `seen` (the time the screen showed) must still match,
//   so a change made on another device or by Google Calendar in the meantime is never overwritten.
// - A length the agent set moves with the booking. Reminders turned off for the appointment stay off after a move.
// - Reminder texts are keyed by the appointment time (src/reminders/plan.ts remKey), so a move plans them again for the
//   new time, a resize (same start) changes nothing, and moving back never sends one twice.
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';
import { addNote } from '../rules/engine';
import { DEFAULT_MINS, MAX_MINS, MIN_MINS, storedMins, validMins, withBooking, lengthLabel, type BookKind } from './duration';

export type BookingChange = { at?: number; mins?: number };
export type BookingResult = { contact: Contact; events: never[]; message: string; refused?: string; ignored?: boolean };

const md = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).format(t);
const mdt = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t);

export function moveBooking(c: Contact, kind: BookKind, change: BookingChange, now: number, tz: string, seen?: number | null): BookingResult {
  const no = (refused: string): BookingResult => ({ contact: c, events: [], message: '', refused });
  const k = tagKind(c.tag);
  if (c.callAt == null || (kind === 'appt' ? k !== 'scheduled' : k !== 'callback'))
    return no(`${c.first} ${c.last} no longer has this ${kind === 'appt' ? 'appointment' : 'callback'}. Select it again.`);
  if (seen != null && seen !== c.callAt)
    return no(`${c.first} ${c.last}'s ${kind === 'appt' ? 'appointment' : 'callback'} was changed somewhere else (now ${mdt(c.callAt, tz)}). Nothing was changed. Check it and try again.`);
  const at = change.at ?? c.callAt;
  if (!Number.isFinite(at)) return no('That time is not valid.');
  if (change.at != null && change.at !== c.callAt && change.at < now - 60_000) return no('That time has already passed. Pick a time still ahead.');
  if (change.mins != null && !validMins(change.mins)) return no(`A booking runs ${MIN_MINS} minutes to ${MAX_MINS / 60} hours.`);
  const moved = at !== c.callAt;
  const resized = change.mins != null && change.mins !== (storedMins(c) ?? DEFAULT_MINS[kind]);
  if (!moved && !resized) return { contact: c, events: [], message: '', ignored: true };
  let next: Contact = withBooking(c, kind, { at, ...(change.mins != null ? { mins: change.mins } : {}) });
  if (moved && kind === 'appt') next = { ...next, confirmedAt: null };   // as before: a moved appointment needs confirming again
  if (moved && c.remOffAt != null && c.remOffAt === c.callAt) next = { ...next, remOffAt: at };
  const what = kind === 'appt' ? 'Appointment' : 'Callback';
  const lines = [moved ? `${what} moved to ${mdt(at, tz)}` : '', resized ? `${what} length set to ${lengthLabel(change.mins!)}` : ''].filter(Boolean).join(', ');
  next = { ...next, notes: addNote(c.notes, `${md(now, tz)}: ${lines}`) };
  const message = `${c.first} ${c.last}: ${kind === 'appt' ? 'appointment' : 'callback'} ${moved ? `moved to ${mdt(at, tz)}` : ''}${moved && resized ? ', ' : ''}${resized ? `now ${lengthLabel(change.mins!)}` : ''}.`;
  return { contact: next, events: [], message };
}
