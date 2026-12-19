// Automatic appointment reminders by text (George, 2026-12-11: "automated appointment reminders for scheduled
// appointments using twilio"). Every few minutes the server looks at each agent's booked contacts and texts the
// reminders that are due, with the agent's own wording from My texts. Pure: which reminders are due right now.
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';
import { digits10 } from '../contacts/phones';
import { contactTz, parts, zoned, addDays } from '../rules/time';
import { DEFAULT_TEXTS, renderText, type MyTexts, type TextFill } from '../quo/quo';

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
export const remKey = (c: Pick<Contact, 'id' | 'callAt'>, k: string) => `${c.id}|${c.callAt}|${k}`;
const apptKey = (c: Pick<Contact, 'id' | 'callAt'>) => `${c.id}|${c.callAt}`;

/** When this reminder is due, or null when it doesn't apply to this appointment (the team's three kinds). */
export function dueAt(k: RemKind, appt: number, tz: string): number | null {
  const p = parts(appt, tz);
  if (k === 'hour') return appt - 60 * MIN;
  if (k === 'confirmToday') return p.h >= 12 ? zoned(p.y, p.m, p.d, MORNING_HOUR, 0, tz) : null;
  const prev = parts(addDays(zoned(p.y, p.m, p.d, 12, 0, tz), -1, tz), tz);
  return zoned(prev.y, prev.m, prev.d, NIGHT_HOUR, 0, tz);
}

export interface DueText { c: Contact; kind: string; key: string; to: string; body: string; rule?: string }

// ---------- each agent's own reminders (George, 2026-12-11: "each agent should be able to choose exactly how their
// auto reminders work and what they say", "add variations so its not always the same text", "ones specific for
// truckers and ones specific for hardcards"). Set up once in My reminders, editable any time. ----------
/** When a reminder goes out: right after booking (George, 2026-12-11: "a confirmation right after the booking"), the day before at a time, the same day at a time, or a set time before. Times are minutes after midnight on the contact's clock. */
export type RemWhen = { kind: 'booked' } | { kind: 'dayBefore'; at: number } | { kind: 'sameDay'; at: number; ifAfter?: number } | { kind: 'before'; mins: number };
/** Who gets it: everyone, truckers (every state list), Hardcards, or one list. */
export type RemFor = 'all' | 'truckers' | 'hardcards' | `list:${string}`;
export interface RemRule { id: string; name: string; on: boolean; when: RemWhen; for: RemFor; texts: string[]; skipConfirmed?: boolean;
  /** Only when the contact has (yes) or hasn't (no) confirmed this appointment. */ ifConfirmed?: 'yes' | 'no' }
export interface RemSetup { paused?: boolean; rules: RemRule[] }

const NIGHT_AT = NIGHT_HOUR * 60, MORNING_AT = MORNING_HOUR * 60;
/** The starting setup: the team's three reminders with the agent's My texts wording. Rule ids match the old kinds so nothing is sent twice. */
export function defaultSetup(on: Partial<RemSettings> = {}, mine?: MyTexts | null): RemSetup {
  const o = { ...DEFAULT_REMINDERS, ...on };
  const t = (k: RemKind) => [mine?.edits?.[k]?.trim() || DEFAULT_TEXTS[k]];
  return { rules: [
    { id: 'booked', name: 'Confirmation right after booking', on: false, when: { kind: 'booked' }, for: 'all', texts: [mine?.edits?.booked?.trim() || DEFAULT_TEXTS.booked] },
    { id: 'confirmTomorrow', name: 'Night before', on: o.confirmTomorrow, when: { kind: 'dayBefore', at: NIGHT_AT }, for: 'all', texts: t('confirmTomorrow'), skipConfirmed: true },
    { id: 'confirmToday', name: 'Morning of', on: o.confirmToday, when: { kind: 'sameDay', at: MORNING_AT, ifAfter: 12 * 60 }, for: 'all', texts: t('confirmToday'), skipConfirmed: true },
    { id: 'hour', name: '1 hour before', on: o.hour, when: { kind: 'before', mins: 60 }, for: 'all', texts: t('hour') },
  ] };
}
/** The agent's rules: their own setup once they saved one, else the team's defaults. */
export function rulesFor(mine: (MyTexts & { reminders?: RemSetup }) | null | undefined, on?: Partial<RemSettings>, agentId?: string): RemRule[] {
  const s = mine?.reminders;
  if (s) return s.paused ? [] : s.rules;
  return startSetup(agentId, on, mine).rules;
}
/** George's team starts from his texts (George, 2026-12-11: "make these the standard auto reminder texts for me
 *  gracie austin aaron sophia marshall dan"); everyone else from the team's three. */
export const GEORGE_SET_AGENTS = ['george', 'gracie', 'austin', 'aaron', 'sophia', 'marshall', 'dan'];
export function startSetup(agentId: string | undefined, on?: Partial<RemSettings>, mine?: MyTexts | null): RemSetup {
  return agentId && GEORGE_SET_AGENTS.includes(agentId) ? georgeSet() : defaultSetup(on, mine);
}

export function forsContact(f: RemFor, c: Pick<Contact, 'list'>): boolean {
  if (f === 'all') return true;
  if (f === 'hardcards') return c.list === 'Hardcards';
  if (f === 'truckers') return c.list !== 'Hardcards';
  return c.list === f.slice(5);
}
export const FOR_LABEL = (f: RemFor) => (f === 'all' ? 'Everyone' : f === 'truckers' ? 'Truckers' : f === 'hardcards' ? 'Hardcards' : f.slice(5));

/** When a rule's reminder is due for this appointment, or null when it doesn't apply. */
export function ruleDue(w: RemWhen, appt: number, tz: string, bookedAt?: number): number | null {
  if (w.kind === 'booked') return bookedAt ? bookedAt : null;   // appointments already there when reminders started don't get one
  const p = parts(appt, tz);
  if (w.kind === 'before') return appt - w.mins * MIN;
  if (w.kind === 'sameDay') {
    if (w.ifAfter != null && p.h * 60 + p.mi < w.ifAfter) return null;
    const at = zoned(p.y, p.m, p.d, Math.floor(w.at / 60), w.at % 60, tz);
    return at < appt - 30 * MIN ? at : null;
  }
  const prev = parts(addDays(zoned(p.y, p.m, p.d, 12, 0, tz), -1, tz), tz);
  return zoned(prev.y, prev.m, prev.d, Math.floor(w.at / 60), w.at % 60, tz);
}
const ruleLate = (w: RemWhen) => (w.kind === 'booked' ? 13 * 60 * MIN : w.kind === 'dayBefore' ? 3 * 60 * MIN : w.kind === 'before' && w.mins >= 180 ? 60 * MIN : 30 * MIN);

/** Which variation a contact gets: the same one every time for this appointment, spread across contacts. */
export function pickText(texts: string[], seed: string): string {
  const list = texts.filter(t => t.trim());
  if (!list.length) return '';
  let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return list[Math.abs(h) % list.length];
}

export function fillFor(c: Contact, tz: string, agentName: string): TextFill {
  return { agent: agentName, tz: zoneAbbr(tz),
    time: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(c.callAt!),
    day: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(c.callAt!),
    when: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(c.callAt!) };
}

/** What a booked contact will get and when (shown on the appointment). */
export interface PlannedText { rule: RemRule; at: number; body: string; key: string; skip?: string }
export function planFor(c: Contact, rules: RemRule[], agentName: string, bookedAt?: number): PlannedText[] {
  if (c.callAt == null) return [];
  const tz = contactTz(c), out: PlannedText[] = [];
  for (const r of rules) {
    if (!r.on || !forsContact(r.for, c)) continue;
    if (r.ifConfirmed && (r.ifConfirmed === 'yes') !== !!c.confirmedAt) continue;
    const booked = r.when.kind === 'booked';
    const at = booked ? (bookedAt ?? 0) : ruleDue(r.when, c.callAt, tz);
    if (at == null) continue;
    const h = booked ? 12 : parts(at, tz).h;
    const body = renderText(pickText(r.texts, `${c.id}|${c.callAt}|${r.id}`), c, fillFor(c, tz, agentName));
    out.push({ rule: r, at, body, key: remKey(c, r.id),
      skip: h < QUIET_START || h >= QUIET_END ? 'outside 8 AM to 9 PM their time' : !body ? 'no text written' : undefined });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The reminders to send now. `seen` is updated in place with appointments seen for the first time. */
export function dueReminders(o: { contacts: Contact[]; now: number; on?: RemSettings; rules?: RemRule[]; state: RemState; agentName: string; mine?: MyTexts | null; firstRun?: boolean;
  /** Last text the agent sent each number (10 digits), by hand or not, from the texting log (George, 2026-12-11). */ lastOut?: Record<string, number> }): DueText[] {
  const { now, state } = o, out: DueText[] = [];
  const rules = o.rules ?? rulesFor(o.mine, o.on);
  for (const c of o.contacts) {
    if (tagKind(c.tag) !== 'scheduled' || c.callAt == null || c.callAt <= now) continue;
    if (c.remOffAt != null && c.remOffAt === c.callAt) continue;     // turned off for this appointment
    const to = (c.phone || c.backup || '').trim();
    if (to.replace(/\D/g, '').length < 10) continue;
    const ak = apptKey(c);
    if (state.seen[ak] == null) state.seen[ak] = o.firstRun ? 0 : now;
    const tz = contactTz(c), h = parts(now, tz).h;
    if (h < QUIET_START || h >= QUIET_END) continue;
    // one text a run per contact: the latest one that is due
    const cands = rules.filter(r => r.on && forsContact(r.for, c))
      .map(r => ({ r, due: ruleDue(r.when, c.callAt!, tz, state.seen[ak]) })).filter((x): x is { r: RemRule; due: number } => x.due != null)
      .sort((a, b) => b.due - a.due);
    for (const { r, due } of cands) {
      if (state.sent[remKey(c, r.id)] || now < due || now - due > ruleLate(r.when)) continue;
      if (r.when.kind !== 'booked' && state.seen[ak] > due - FRESH_MS) continue;
      // George rule (2026-12-19, Bradley): the morning-of and 1-hour-before texts ALWAYS go out when they are on, even
      // after the contact confirmed. Only the night-before text may be skipped for a confirmed contact.
      const always = r.when.kind === 'sameDay' || r.when.kind === 'before';
      if (!always && r.skipConfirmed && c.confirmedAt && c.confirmedAt > due - 24 * 60 * MIN) continue;   // already confirmed
      if (r.ifConfirmed && (r.ifConfirmed === 'yes') !== !!c.confirmedAt
        && (!always || cands.some(x => x.r !== r && x.r.when.kind === r.when.kind && (!x.r.ifConfirmed || (x.r.ifConfirmed === 'yes') === !!c.confirmedAt)))) continue;
      if (r.when.kind === 'before' && c.callAt - now < r.when.mins * 2 / 3 * MIN) continue;     // 1 hour before: not under 40 minutes
      // George's rules: no morning-of text on the day the booking confirmation went out; nothing within 2 hours of the
      // last reminder unless they confirmed
      const prior = [...rules.filter(x => x.id !== r.id).map(x => state.sent[remKey(c, x.id)] ?? 0), o.lastOut?.[digits10(to)] ?? 0].filter(t => t > 0);
      if (r.when.kind === 'sameDay' && rules.some(x => x.when.kind === 'booked' && (state.sent[remKey(c, x.id)] ?? 0) > 0
        && sameDay(state.sent[remKey(c, x.id)], now, tz))) continue;
      if (r.when.kind !== 'booked' && !c.confirmedAt && prior.some(t => now - t < 2 * 60 * MIN)) continue;
      const body = renderText(pickText(r.texts, `${c.id}|${c.callAt}|${r.id}`), c, fillFor(c, tz, o.agentName));
      if (!body) continue;
      out.push({ c, kind: r.id, rule: r.name, key: remKey(c, r.id), to, body });
      break;
    }
  }
  return out;
}

const sameDay = (a: number, b: number, tz: string) => { const x = parts(a, tz), y = parts(b, tz); return x.y === y.y && x.m === y.m && x.d === y.d; };

// George's own reminder texts (2026-12-11), offered to every agent as a starting set in My reminders.
// Non-union = truckers, union = Hardcards ({union} is the Hardcard's union).
export function georgeSet(): RemSetup {
  return { rules: [
    { id: 'g-conf', name: 'Confirmation (truckers)', on: true, when: { kind: 'booked' }, for: 'truckers', texts: [
      "Great talking with you, {first}\nI have you scheduled for {dayat} to go over your no-cost and permanent benefits we discussed.\nI'll send you another reminder before our call, if you could let me know you got this message. Thanks!",
      "Good talking with you, {first}\nI've got you down for {dayat} to go over the no-cost and permanent benefits we talked about.\nI'll send a reminder before the call. Can you let me know you got this? Thanks!",
      "Great speaking with you, {first}\nYou're scheduled for {dayat} so we can go over your no-cost and permanent benefits.\nI'll shoot you a reminder before our call. Just reply so I know this came through. Thanks!"] },
    { id: 'g-conf-u', name: 'Confirmation (Hardcards)', on: true, when: { kind: 'booked' }, for: 'hardcards', texts: [
      "Great talking with you, {first}\nI have you scheduled for {dayat} to go over the permanent benefits you have through {union}.\nI'll send you a reminder before our call. Please reply so I know you got this. Thanks!",
      "Good talking with you, {first}\nI've got you down for {dayat} to go over the permanent benefits you have through {union}.\nI'll send a reminder before the call. Can you let me know you got this? Thanks!",
      "Great speaking with you, {first}\nYou're scheduled for {dayat} so we can go over the permanent benefits you have through {union}.\nI'll shoot you a reminder before our call. Just reply so I know this came through. Thanks!"] },
    { id: 'g-am', name: 'Morning of (truckers)', on: true, when: { kind: 'sameDay', at: 8 * 60, ifAfter: 9 * 60 + 30 }, for: 'truckers', texts: [
      "Good morning {first}! Giving you a heads up that I'll be calling at {at} to go over and activate your benefits and show you what you have access to. Give this a thumbs up when you see this.",
      "Morning {first}! Just a heads up, I'm calling at {at} today to go over and activate your benefits and show you what you have access to. Give this a thumbs up when you see it.",
      "Good morning {first}, reminder that I'll be reaching out at {at} today to activate your benefits and walk you through what you have access to. Thumbs up when you see this."] },
    { id: 'g-am-u', name: 'Morning of (Hardcards)', on: true, when: { kind: 'sameDay', at: 8 * 60, ifAfter: 9 * 60 + 30 }, for: 'hardcards', texts: [
      "Good morning {first}, just giving you a quick reminder about our call today at {at} to go over the permanent benefits you have through {union}! Please acknowledge this message if you're able so I know you can make it. Thanks see you soon!"] },
    { id: 'g-1h-yes', name: '1 hour before (confirmed)', on: true, when: { kind: 'before', mins: 60 }, for: 'all', ifConfirmed: 'yes', texts: [
      "Awesome, thanks {first}! Just a heads up I'll be calling in about an hour, at {at}. Speak soon!",
      "Thanks {first}! I'll be calling in about an hour, at {at}. Talk soon!",
      "Perfect, {first}. Quick reminder I'm calling at {at}, about an hour from now. Speak soon!"] },
    { id: 'g-1h-no', name: '1 hour before (not confirmed)', on: true, when: { kind: 'before', mins: 60 }, for: 'all', ifConfirmed: 'no', texts: [
      "Hey {first}, hope your day's going well! Still planning to call you at {at}. Just reply with a thumbs up, or tell me what works better.",
      "Hi {first}, hope your day's going well. I'm planning to call at {at}. Give this a thumbs up, or let me know what time works better.",
      "Hey {first}, just checking we're still good for {at} today. Reply with a thumbs up or tell me a better time."] },
  ] };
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
