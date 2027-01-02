// Appointments calendar (brief section 7). Builds the APPOINTMENTS calendar event for a booking, matches calendar
// events back to contacts by phone (the old syncAppointments), lays out the week view, and writes .ics files.
// Pure functions: the Google Calendar calls themselves live on the server and only pass these shapes through.
import type { Contact, LogEvent } from '../rules/types';
import { tagKind } from '../rules/tags';
import { DAY_MS, addDays, parts, startOfDay, zoned } from '../rules/time';
import { fmtPhone, digits10 } from '../contacts/phones';
import type { SaleRecord, NoSaleRecord } from '../rules/results';
import { holdMins } from './duration';
import { isApptNote } from './apptNotes';

export type EventKind = 'appt' | 'callback';

export interface CalEvent {
  kind: EventKind;
  title: string;
  start: number;
  end: number;
  description: string;
  location: string;
  guests: string[];
}

/** The event for a booked appointment (30 min) or callback (10 min), or `opts.mins` when the agent set a length. Same title and details as the v27 sheet. */
export function eventFor(c: Contact, kind: EventKind, when: number, opts: { email?: string; note?: string; mins?: number } = {}): CalEvent {
  const name = `${c.first.trim()} ${c.last.trim()}`.trim();
  const ph = c.phone.trim() || c.backup.trim();
  const pf = fmtPhone(ph) ?? ph;
  const co = c.company.trim(), st = c.state.trim(), zone = String(c.zone || '').trim();
  const title = (kind === 'callback' ? 'CALL BACK - ' : '') + [name, co, pf, st].filter(Boolean).join(' - ');
  const note = String(opts.note ?? '').trim();
  const description = `Phone: ${pf}\nUnion / Company: ${co}` + (zone && zone !== '?' ? `\nContact time zone: ${zone}` : '')
    + (note ? `\n\n${note}` : '');
  return {
    kind, title, start: when, end: when + (opts.mins ?? (kind === 'callback' ? 10 : 30)) * 60_000, description,
    location: [c.city.trim(), st].filter(Boolean).join(', '),
    guests: opts.email?.trim() ? [opts.email.trim()] : [],
  };
}

// ---------- matching calendar events back to contacts ----------
export interface ExternalEvent { id: string; title: string; description: string; start: number; allDay?: boolean }
export interface SyncReport {
  matched: number;
  updates: { contactId: string; callAt: number }[];
  notTagged: string[];   // upcoming appointments whose contact is not tagged Scheduled
  unmatched: string[];   // events with no phone that matches a contact
}

const PHONE_RX = /\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/g;

/**
 * Reads the APPOINTMENTS calendar back into the app. Each event is matched to a contact by a phone number in its
 * title or description. A Scheduled contact takes the soonest upcoming event time (or the latest past one).
 * Contacts that are not tagged Scheduled are never changed, so an old time is never written back.
 * Callback events ("CALL BACK - ...") are left out: they are not appointments.
 */
export function matchEvents(events: ExternalEvent[], contacts: Contact[], now: number): SyncReport {
  const byPhone = new Map<string, Contact>();
  for (const c of contacts) for (const p of [c.phone, c.backup]) { const d = digits10(p); if (d.length === 10 && !byPhone.has(d)) byPhone.set(d, c); }
  const per = new Map<string, { c: Contact; times: number[]; title: string }>();
  const unmatched: string[] = [];
  for (const ev of events) {
    if (ev.allDay || /^CALL BACK/i.test(ev.title)) continue;
    const found = `${ev.title} ${ev.description}`.match(PHONE_RX) ?? [];
    const hit = found.map(f => byPhone.get(digits10(f))).find(Boolean);
    if (!hit) { unmatched.push(ev.title); continue; }
    const p = per.get(hit.id) ?? { c: hit, times: [], title: ev.title };
    p.times.push(ev.start);
    per.set(hit.id, p);
  }
  const updates: SyncReport['updates'] = [], notTagged: string[] = [];
  for (const { c, times, title } of per.values()) {
    const future = times.filter(t => t >= now).sort((a, b) => a - b);
    const pick = future.length ? future[0] : Math.max(...times);
    if (tagKind(c.tag) !== 'scheduled') { if (pick >= now) notTagged.push(title); continue; }
    if (c.callAt !== pick) updates.push({ contactId: c.id, callAt: pick });
  }
  return { matched: per.size, updates, notTagged, unmatched };
}

export function syncMessage(r: SyncReport): string {
  let msg = `Appointments matched to contacts: ${r.matched} (${r.updates.length} updated).`;
  if (r.notTagged.length) msg += `\nUpcoming appointments for contacts not tagged Scheduled: ${r.notTagged.slice(0, 10).join('; ')}`;
  if (r.unmatched.length) msg += `\nNo contact matched these events (phone not found): ${r.unmatched.slice(0, 10).join('; ')}`;
  return msg;
}

// ---------- week view ----------
export type ItemKind = 'appt' | 'callback' | 'followup' | 'sold' | 'presented' | 'noshow';
export interface CalItem {
  key: string;
  contactId: string;
  kind: ItemKind;
  at: number;
  allDay?: boolean;
  label: string;          // status shown on the card
  detail?: string;
  /** Booked appointments and callbacks: minutes held on the calendar (calendar engine, 2026-12-21). */
  mins?: number;
}

/** Monday 00:00 of the week holding `ms`. */
export function weekStart(ms: number, tz: string): number {
  const p = parts(ms, tz);
  return addDays(startOfDay(ms, tz), -((p.wd + 6) % 7), tz);
}

/**
 * Everything on the calendar between `from` and `to`: booked appointments, callbacks, follow-ups from no-sale
 * forms, and the results already recorded (sold, presented, no-show).
 */
/** Appointment times written in a contact's notes ("Scheduled Fri 11/13 11:00 AM", "No-showed (appt 11/13 11:00 AM)"). */
export function apptTimesInNotes(notes: string, near: number, tz: string): number[] {
  const y0 = parts(near, tz).y, out: number[] = [];
  // what an agent typed is never read as the time of an appointment
  for (const m of notes.split(' | ').filter(l => !isApptNote(l)).join(' | ').matchAll(/(?:Scheduled\s+\w{3}\s+|appt\s+)(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})\s*([AP]M)/gi)) {
    const mo = +m[1], d = +m[2], h = (+m[3] % 12) + (/p/i.test(m[5]) ? 12 : 0);
    for (const y of [y0 - 1, y0, y0 + 1]) out.push(zoned(y, mo, d, h, +m[4], tz));
  }
  return out;
}
/** The appointment a result belongs to: the latest one written in the notes at or before the moment the result was
 *  recorded (an hour of slack for results entered early), within 10 days. Null when the notes don't say. */
export function apptFor(c: Contact | undefined, recordedAt: number, tz: string): number | null {
  if (!c) return null;
  const t = apptTimesInNotes(c.notes, recordedAt, tz).filter(x => x <= recordedAt + 3_600_000 && x >= recordedAt - 10 * DAY_MS);
  return t.length ? Math.max(...t) : null;
}

export function calendarItems(contacts: Contact[], sales: SaleRecord[], noSales: NoSaleRecord[], log: LogEvent[],
                              from: number, to: number, now: number, tz: string): CalItem[] {
  const out: CalItem[] = [];
  const today = startOfDay(now, tz);
  const inRange = (t: number) => t >= from && t < to;
  const byId = new Map(contacts.map(c => [c.id, c]));
  // Called into (George 2026-12-09): the call itself is the appointment, so it shows at the moment of the call with
  // its result on it, whether or not Results is ticked. The result it claims isn't drawn a second time.
  const claimed = new Set<string>();
  const saleTxt = (s: SaleRecord) => (s.declined ? 'Declined' : `${s.alpType} ALP $${Math.round(s.alp).toLocaleString('en-US')}`);
  const spouseTxt = (s: SaleRecord) => { const sp = sales.find(x => x.spouse && x.contactId === s.contactId && x.at === s.at);
    return sp ? ` + spouse ${sp.declined ? 'declined' : `${sp.alpType} $${Math.round(sp.alp).toLocaleString('en-US')}`}` : ''; };
  log.forEach((e, i) => {
    if (e.kind !== 'Tag' || tagKind(e.tag) !== 'calledInto') return;
    const near = (t: number, id: string) => id === e.contactId && t >= e.at - 3_600_000 && t <= e.at + 3 * DAY_MS;
    const si = sales.findIndex((x, j) => !x.spouse && !claimed.has('s' + j) && (near(x.at, x.contactId) || (x.calledInto && x.contactId === e.contactId && Math.abs(x.at - e.at) <= 7 * DAY_MS)));
    const ni = si < 0 ? noSales.findIndex((x, j) => !claimed.has('n' + j) && (near(x.at, x.contactId) || (x.calledInto && x.contactId === e.contactId && Math.abs(x.at - e.at) <= 7 * DAY_MS))) : -1;
    const xi = si < 0 && ni < 0 ? log.findIndex((x, j) => !claimed.has('x' + j) && x.kind === 'Tag' && tagKind(x.tag) === 'noshow' && x.at > e.at && near(x.at, x.contactId)) : -1;
    if (si >= 0) claimed.add('s' + si); if (ni >= 0) claimed.add('n' + ni); if (xi >= 0) claimed.add('x' + xi);
    if (!inRange(e.at)) return;
    const s = si >= 0 ? sales[si] : null;
    const detail = s ? `Sold · ${saleTxt(s)}${spouseTxt(s)}`
      : ni >= 0 ? 'Presented, no sale' : xi >= 0 ? 'No-show' : e.at < now ? 'How did it go? Mark Sold, Presented or No-show' : undefined;
    out.push({ key: 'ci' + i, contactId: e.contactId, kind: 'appt', at: e.at, label: 'Called into', detail });
  });
  // results sit at the time of the appointment, not the moment they were recorded (George, 2026-11-26)
  const when = (id: string, at: number) => apptFor(byId.get(id), at, tz) ?? at;
  for (const c of contacts) {
    const k = tagKind(c.tag);
    if (c.callAt == null || !inRange(c.callAt)) continue;
    if (k === 'scheduled') {
      const confirmed = c.confirmedAt != null && c.confirmedAt >= today;
      out.push({ key: 'a' + c.id, contactId: c.id, kind: 'appt', at: c.callAt, mins: holdMins(c, 'appt'),
        label: c.callAt < now ? 'Did they show?' : confirmed ? 'Confirmed' : c.callAt < today + 2 * DAY_MS ? 'Confirm' : 'Booked' });
    } else if (k === 'callback') {
      out.push({ key: 'c' + c.id, contactId: c.id, kind: 'callback', at: c.callAt, mins: holdMins(c, 'callback'), label: 'Callback' });
    }
  }
  sales.forEach((s, i) => { if (claimed.has('s' + i) || s.spouse) return; const at = when(s.contactId, s.at); if (inRange(at)) out.push({ key: 's' + i, contactId: s.contactId, kind: 'sold', at, label: 'Sold',
    detail: saleTxt(s) + spouseTxt(s) }); });
  noSales.forEach((n, i) => {
    const at = when(n.contactId, n.at);
    if (inRange(at) && !claimed.has('n' + i)) out.push({ key: 'n' + i, contactId: n.contactId, kind: 'presented', at, label: 'Presented',
      detail: n.objections.join(', ') || n.reason });
    if (n.followUp) {
      const [y, m, d] = n.followUp.split('-').map(Number);
      const t = zoned(y, m, d, 0, 0, tz);   // all day: listed first on its day
      if (inRange(t)) out.push({ key: 'f' + i, contactId: n.contactId, kind: 'followup', at: t, allDay: true, label: 'Follow up',
        detail: n.followUpNote || undefined });
    }
  });
  log.forEach((e, i) => {
    if (e.kind !== 'Tag' || tagKind(e.tag) !== 'noshow' || claimed.has('x' + i)) return;
    const at = when(e.contactId, e.at);
    if (inRange(at)) out.push({ key: 'x' + i, contactId: e.contactId, kind: 'noshow', at, label: 'No-show' });
  });
  return out.sort((a, b) => a.at - b.at);
}

// ---------- .ics files (Add to calendar, before Google Calendar is connected) ----------
const icsTime = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function toIcs(events: (CalEvent & { uid: string })[], stamp: number): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Truckers//Appointments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@truckers`, `DTSTAMP:${icsTime(stamp)}`, `DTSTART:${icsTime(e.start)}`, `DTEND:${icsTime(e.end)}`,
      `SUMMARY:${icsText(e.title)}`, `DESCRIPTION:${icsText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${icsText(e.location)}`);
    if (e.kind === 'appt') lines.push('BEGIN:VALARM', 'TRIGGER:-PT60M', 'ACTION:DISPLAY', 'DESCRIPTION:Appointment in 1 hour', 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
