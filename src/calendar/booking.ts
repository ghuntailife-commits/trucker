// Booking link (George, 2026-12-01: calendar upgrade): a page a contact opens from a text or email to pick an open
// half hour on the agent's calendar, like Google's appointment schedules. The agent turns it on in Calendar settings;
// the link carries a random token, not the agent's name. A booking reaches the agent's Dispatch through their inbox
// (src/app-store/inbox.ts) as a booked appointment. Pure, tested in test/booking.test.ts.
import type { Contact } from '../rules/types';
import { TAGS, tagKind } from '../rules/tags';
import { addNote } from '../rules/engine';
import { addDays, parts, startOfDay } from '../rules/time';
import { digits10 } from '../contacts/phones';
import { zoneFor } from '../contacts/zones';
import { isOpen, SLOT_MIN, type WorkHours } from './grid';

export interface Booking {
  on: boolean;
  /** Random, in the link. A new one turns the old link off. */
  token: string;
  /** How many days ahead people can book. */
  days: number;
  /** Hours of notice needed before a booking. */
  notice: number;
  /** Shown at the top of the page. */
  title?: string;
  note?: string;
}
export const DEFAULT_BOOKING: Omit<Booking, 'token'> = { on: true, days: 14, notice: 2, title: 'Book a time to go over your benefits' };

export function newToken(rand: () => number = Math.random): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 10 }, () => abc[Math.floor(rand() * abc.length)]).join('');
}
export const bookingPath = (token: string) => `/book/${token}`;

/** Times already taken: booked appointments and callbacks still ahead. */
export const takenTimes = (contacts: Pick<Contact, 'tag' | 'callAt'>[], now: number) =>
  contacts.filter(c => c.callAt != null && c.callAt > now && (tagKind(c.tag) === 'scheduled' || tagKind(c.tag) === 'callback')).map(c => c.callAt!);

/** Every open half hour inside working hours, from `notice` hours from now to `days` days ahead. */
export function openSlots(o: { now: number; tz: string; hours: WorkHours; days: number; notice: number; taken: number[]; busy: { start: number; len: number }[] }): number[] {
  const out: number[] = [];
  const first = o.now + o.notice * 3_600_000;
  const day0 = startOfDay(o.now, o.tz);
  for (let d = 0; d <= o.days; d++) {
    const day = addDays(day0, d, o.tz);
    if (!o.hours.days.includes(parts(day, o.tz).wd)) continue;
    for (let m = o.hours.start; m + SLOT_MIN <= o.hours.end; m += SLOT_MIN) {
      const t = day + m * 60_000;
      if (t >= first && isOpen(o.taken, t, o.busy)) out.push(t);
    }
  }
  return out;
}

export interface BookForm { at: number; first: string; last: string; phone: string; email?: string; note?: string }

/** What a booking changes: the contact with that phone number booked for the time, or a new contact. */
export function applyBooking(contacts: Contact[], f: BookForm, now: number, tz: string, newId: string): { changed?: Contact; added?: Contact } {
  const md = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' });
  const when = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(f.at);
  const line = `${md.format(now)}: Booked online for ${when}${f.note?.trim() ? ` (“${f.note.trim().slice(0, 200)}”)` : ''}`;
  const d = digits10(f.phone);
  const hit = d.length === 10 ? contacts.find(c => digits10(c.phone) === d || digits10(c.backup) === d) : undefined;
  const email = f.email?.trim() || undefined;
  if (hit) return { changed: { ...hit, tag: TAGS.scheduled, callAt: f.at, confirmedAt: now, noShowTries: 0, callbackTries: 0,
    holdUntil: null, ...(email ? { email } : {}), notes: addNote(hit.notes, line) } };
  const first = f.first.trim().slice(0, 60), last = f.last.trim().slice(0, 60);
  return { added: { id: newId, list: 'Booked online', tag: TAGS.scheduled, dials: 0, first, last, phone: d.length === 10 ? d : f.phone.trim(),
    job: '', company: '', city: '', state: '', backup: '', notes: addNote('', line), lastDialed: null, status: '', callAt: f.at, linkedin: '',
    zone: zoneFor({ city: '', state: '', phone: d, backup: '' }).zone, newNumberMark: null, callbackTries: 0, noShowTries: 0, swapMemo: null,
    seq: 1, confirmedAt: now, addedAt: now, ...(email ? { email } : {}) } as Contact };
}

/** Checks a booking form; returns what's wrong in plain words, or ''. */
export function checkForm(f: Partial<BookForm>, open: number[]): string {
  if (!f.first?.trim()) return 'Please add your first name.';
  if (digits10(f.phone ?? '').length !== 10) return 'Please add a 10-digit phone number.';
  if (f.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return 'That email doesn’t look right.';
  if (typeof f.at !== 'number' || !open.includes(f.at)) return 'That time was just taken. Please pick another.';
  return '';
}
