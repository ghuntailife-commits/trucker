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
import { DEFAULT_MINS, MAX_MINS, MIN_MINS, eventMins, storedMins, validMins, withBooking, lengthLabel, type BookKind } from './duration';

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

/** What a sync request told Google about one booking (start, end, kind), kept to check the answer against. */
export type SentBooking = { kind: BookKind; start: number; end: number };

/** A move or length change made in Google Calendar (calendar engine, Codex review 2026-12-21). Applied only when the
 *  contact still has the very booking that request sent (same kind, time and length): a newer edit made here while the
 *  request was out, or a booking closed meanwhile, wins, and the next sync sends Dispatch's version to Google.
 *  A move clears an appointment's confirmation and carries "reminders off"; a length change alone keeps both.
 *  Returns null when nothing should change. */
export function googleChange(c: Contact, change: { start: number; mins?: number }, sent: SentBooking | undefined, now: number, tz: string): Contact | null {
  if (!sent || c.callAt == null || c.callAt !== sent.start) return null;
  const k = tagKind(c.tag), kind = sent.kind;
  if (kind === 'appt' ? k !== 'scheduled' : k !== 'callback') return null;
  if (eventMins(c, kind) * 60_000 !== sent.end - sent.start) return null;          // length changed here since
  if (!Number.isFinite(change.start) || change.start <= 0) return null;
  const moved = change.start !== c.callAt;
  const mins = change.mins != null && validMins(change.mins) && change.mins !== eventMins(c, kind) ? change.mins : null;
  if (!moved && mins == null) return null;
  let next: Contact = withBooking(c, kind, { at: change.start, ...(mins != null ? { mins } : {}) });
  if (moved && kind === 'appt') next = { ...next, confirmedAt: null };
  if (moved && c.remOffAt != null && c.remOffAt === c.callAt) next = { ...next, remOffAt: change.start };
  const what = kind === 'appt' ? 'Appointment' : 'Callback';
  const line = [moved ? `${what} moved in Google Calendar to ${mdt(change.start, tz)}` : '', mins != null ? `${moved ? 'length' : `${what} length`} changed in Google Calendar to ${lengthLabel(mins)}` : ''].filter(Boolean).join(', ');
  return { ...next, notes: addNote(c.notes, `${md(now, tz)}: ${line}`) };
}
