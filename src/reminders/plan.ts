// Automatic appointment reminders by text (George, 2026-12-11: "automated appointment reminders for scheduled
// appointments using twilio"). Every few minutes the server looks at each agent's booked contacts and texts the
// reminders that are due, with the agent's own wording from My texts. Pure: which reminders are due right now.
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';
import { contactTz, parts, zoned, addDays } from '../rules/time';
import { textFor, type MyTexts } from '../quo/quo';

export type RemKind = 'confirmTomorrow' | 'confirmToday' | 'hour';
export const REM_KINDS: RemKind[] = ['confirmTomorrow', 'confirmToday', 'hour'];
export type RemSettings = Record<RemKind, boolean>;
/** Night before + an hour before; the morning one is off so nobody gets three texts. */
export const DEFAULT_REMINDERS: RemSettings = { confirmTomorrow: true, confirmToday: false, hour: true };
export const REM_LABEL: Record<RemKind, string> = { confirmTomorrow: 'Night before, 6 PM their time', confirmToday: 'Morning of, 9 AM their time (afternoon and evening appointments)', hour: '1 hour before' };

/** Texts only go out between 8 AM and 9 PM on the contact's clock. */
export const QUIET_START = 8, QUIET_END = 21;
const NIGHT_HOUR = 18, MORNING_HOUR = 9, MIN = 60_000;
/** A reminder this soon after booking adds nothing: they just got the "You're all set" text. */
const FRESH_MS = 3 * 60 * MIN;

/** What the server remembers per agent: reminders sent, and when each appointment was first seen (≈ booked). */
export interface RemState { sent: Record<string, number>; seen: Record<string, number> }
export const remKey = (c: Pick<Contact, 'id' | 'callAt'>, k: RemKind) => `${c.id}|${c.callAt}|${k}`;
const apptKey = (c: Pick<Contact, 'id' | 'callAt'>) => `${c.id}|${c.callAt}`;

/** When this reminder is due, or null when it doesn't apply to this appointment. */
export function dueAt(k: RemKind, appt: number, tz: string): number | null {
  const p = parts(appt, tz);
  if (k === 'hour') return appt - 60 * MIN;
  if (k === 'confirmToday') return p.h >= 12 ? zoned(p.y, p.m, p.d, MORNING_HOUR, 0, tz) : null;
  const prev = parts(addDays(zoned(p.y, p.m, p.d, 12, 0, tz), -1, tz), tz);
  return zoned(prev.y, prev.m, prev.d, NIGHT_HOUR, 0, tz);
}
/** How late a reminder may still go out (the night one until 9 PM, the others within 30 minutes). */
const lateBy = (k: RemKind) => (k === 'confirmTomorrow' ? 3 * 60 * MIN : 30 * MIN);

export interface DueText { c: Contact; kind: RemKind; key: string; to: string; body: string }

/** The reminders to send now. `seen` is updated in place with appointments seen for the first time. */
export function dueReminders(o: { contacts: Contact[]; now: number; on: RemSettings; state: RemState; agentName: string; mine?: MyTexts | null; firstRun?: boolean }): DueText[] {
  const { now, on, state } = o, out: DueText[] = [];
  for (const c of o.contacts) {
    if (tagKind(c.tag) !== 'scheduled' || c.callAt == null || c.callAt <= now) continue;
    const to = (c.phone || c.backup || '').trim();
    if (to.replace(/\D/g, '').length < 10) continue;
    const ak = apptKey(c);
    if (state.seen[ak] == null) state.seen[ak] = o.firstRun ? 0 : now;
    const tz = contactTz(c), h = parts(now, tz).h;
    if (h < QUIET_START || h >= QUIET_END) continue;
    // one text a run per contact: the latest one that is due
    for (const k of [...REM_KINDS].reverse()) {
      if (!on[k] || state.sent[remKey(c, k)]) continue;
      const due = dueAt(k, c.callAt, tz);
      if (due == null || now < due || now - due > lateBy(k)) continue;
      if (state.seen[ak] > due - FRESH_MS) continue;
      if (k !== 'hour' && c.confirmedAt && c.confirmedAt > due - 24 * 60 * MIN) continue;   // already confirmed
      if (k === 'hour' && c.callAt - now < 20 * MIN) continue;
      const za = zoneAbbr(tz);
      const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(c.callAt);
      const body = textFor(k, c, { agent: o.agentName, tz: za, time,
        day: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(c.callAt),
        when: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(c.callAt) }, o.mine);
      out.push({ c, kind: k, key: remKey(c, k), to, body });
      break;
    }
  }
  return out;
}

const ABBR: Record<string, string> = { 'America/New_York': 'ET', 'America/Chicago': 'CT', 'America/Denver': 'MT', 'America/Phoenix': 'MT', 'America/Los_Angeles': 'PT', 'America/Anchorage': 'AKT', 'Pacific/Honolulu': 'HT' };
const zoneAbbr = (tz: string) => ABBR[tz] ?? 'ET';

/** Drops what is more than three days old so the record stays small. */
export function pruneState(s: RemState, now: number): RemState {
  const keep = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([k, at]) => {
    const appt = Number(k.split('|')[1]); return (Number.isFinite(appt) ? appt : at) > now - 3 * 86_400_000;
  }));
  return { sent: keep(s.sent), seen: keep(s.seen) };
}
