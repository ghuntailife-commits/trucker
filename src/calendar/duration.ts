// Calendar engine (2026-12-21): how long a booked appointment or callback lasts.
// Nothing stored = the defaults Dispatch has always used: an appointment is 30 minutes and a callback is a 10-minute
// Google Calendar event. On Dispatch's own calendar a callback with no length set still holds a 30-minute slot, as before.
// An agent who resizes a booking stores its length on the contact (Contact.callLen), tied to that booking's time.
import type { Contact } from '../rules/types';

export type BookKind = 'appt' | 'callback';
export const DEFAULT_MINS: Record<BookKind, number> = { appt: 30, callback: 10 };
/** What a booking with no stored length holds on Dispatch's calendar (overlaps, openings, the grid). */
export const DEFAULT_HOLD_MINS = 30;
export const MIN_MINS = 5, MAX_MINS = 8 * 60;
/** Lengths offered where dragging isn't handy (phones, keyboards). */
export const LENGTH_CHOICES = [10, 15, 20, 30, 45, 60, 90, 120];

export const validMins = (m: unknown): m is number => typeof m === 'number' && Number.isInteger(m) && m >= MIN_MINS && m <= MAX_MINS;

/** The length the agent set for this contact's current booking, or null when it uses the default. */
export function storedMins(c: Pick<Contact, 'callAt' | 'callLen'>): number | null {
  const l = c.callLen;
  return l && c.callAt != null && l.at === c.callAt && validMins(l.mins) ? l.mins : null;
}
/** Event length (Google Calendar, .ics, the "when" line). */
export const eventMins = (c: Pick<Contact, 'callAt' | 'callLen'>, kind: BookKind) => storedMins(c) ?? DEFAULT_MINS[kind];
/** Time held on Dispatch's calendar: overlaps, open slots, the grid. */
export const holdMins = (c: Pick<Contact, 'callAt' | 'callLen'>) => storedMins(c) ?? DEFAULT_HOLD_MINS;

/** A contact with its booking moved and/or resized. The length moves with the booking; `mins` equal to the
 *  default for the kind clears the stored length so the record stays as it was. */
export function withBooking<C extends Pick<Contact, 'callAt' | 'callLen'>>(c: C, kind: BookKind, change: { at?: number; mins?: number }): C {
  const at = change.at ?? c.callAt;
  if (at == null) return c;
  const mins = change.mins ?? storedMins(c);
  if (mins != null && !validMins(mins)) throw new Error(`A booking runs ${MIN_MINS} minutes to ${MAX_MINS / 60} hours.`);
  const keep = mins != null && !(change.mins != null && mins === DEFAULT_MINS[kind] && storedMins(c) == null);
  return { ...c, callAt: at, callLen: keep ? { at, mins } : null };
}

export const lengthLabel = (m: number) => m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m / 60} hr`;
