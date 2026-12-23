// Today tab backend contracts for the redesign (Claude, 2026-12-22). Pure, read-only helpers over data the Today
// page already has (useDialer's today/queue/log/calls/stats, the agent's goals). Nothing here changes who is on
// Today, the order, eligibility, suppression, resting or auto-advance. See docs/today-backend-contracts.md.
import type { TodayRow, TodayReason } from '../rules/today';
import type { Contact, LogEvent } from '../rules/types';
import { tagKind, tagShort } from '../rules/tags';
import { localHour } from '../rules/time';
import { holdMins } from '../calendar/duration';

// ---------------------------------------------------------------- 1. Why this contact is here / next

export interface RowExplanation {
  /** One short line, e.g. "Callback due now", "Saved order · #12 of this pass". */
  headline: string;
  /** Extra facts, plain English, most useful first. Empty when there is nothing more to say. */
  details: string[];
  /** Machine-readable source, for icons and colors. 'added' = added by hand, 'list' = a dialing list is on. */
  source: TodayReason['source'] | 'added' | 'list' | 'done';
}

const SOURCE_LINE: Record<TodayReason['source'], string> = {
  callbackDue: 'Callback due now',
  followUp: 'Follow-up after a presentation',
  savedOrder: 'In the order from your last re-sort',
  autoPm: 'Afternoon retry of a morning no-answer',
  pmRetry: 'Afternoon retry',
  newNumber: 'New number found',
  fresh: 'Fresh contact, never dialed',
  due: 'Due for a call today',
  extra: 'Extra pass after a re-sort',
};

/** Explains one Today row from the rules' own facts. Deterministic, no AI. */
export function explainRow(row: Pick<TodayRow, 'why' | 'done' | 'reason' | 'contact' | 'quiet'>): RowExplanation {
  const c = row.contact;
  if (row.done) return { headline: row.why.replace(/^DONE TODAY - /, 'Done today · '), details: [], source: 'done' };
  if (!row.reason) {
    if (row.why === 'Added by you') return { headline: 'Added to Today by you', details: [], source: 'added' };
    if (row.why.endsWith(' · added by you')) return { headline: `${row.why.slice(0, -' · added by you'.length)} · added to Today by you`, details: [], source: 'added' };
    return { headline: `From your dialing list${row.why ? ` · ${row.why}` : ''}`, details: [], source: 'list' };
  }
  const r = row.reason;
  const d: string[] = [];
  if (r.callbackDue && c.callAt != null) d.push('A timed callback whose time has come goes to the top.');
  if (r.source === 'savedOrder' && r.savedAt != null) d.push(`Position ${r.savedAt + 1} in the saved order.`);
  if (r.focusCompany) d.push('Matches a company you put first in My Today.');
  if (r.freshScore != null) d.push('Ranked by what has booked before for contacts like this.');
  if (r.sameBlockDials > 0) d.push(`Already dialed ${r.sameBlockDials} time${r.sameBlockDials === 1 ? '' : 's'} at this time of day, so it sits a little lower.`);
  if (c.dials > 0) d.push(`${c.dials} dial${c.dials === 1 ? '' : 's'} so far.`);
  if (r.quiet) d.push(r.quiet === 'early' ? 'Too early in their time zone: held at the bottom.' : 'Too late in their time zone: held at the bottom.');
  return { headline: row.why && row.why !== SOURCE_LINE[r.source] && r.source !== 'savedOrder' ? row.why : SOURCE_LINE[r.source], details: d, source: r.source };
}

/** What decided the first contact of the dialing line (mirrors the `line` memo in app/page.tsx, read-only). */
export type LineMode = 'callbackCutIn' | 'startHere' | 'screenOrder' | 'rules';
export function lineMode(o: { first: Pick<TodayRow, 'contact'> | undefined; now: number; anchorActive: boolean; anchorAt: number;
  sortedOrFiltered: boolean }): LineMode {
  const c = o.first?.contact;
  if (c && tagKind(c.tag) === 'callback' && c.callAt != null && c.callAt <= o.now && (!o.anchorActive || c.callAt > o.anchorAt)) return 'callbackCutIn';
  if (o.anchorActive) return 'startHere';
  return o.sortedOrFiltered ? 'screenOrder' : 'rules';
}
export const LINE_MODE_TEXT: Record<LineMode, string> = {
  callbackCutIn: 'A callback came due, so it cuts in first.',
  startHere: 'Going down from the row you picked.',
  screenOrder: 'Going in the order on screen (your sort or tab).',
  rules: 'Going in Dispatch’s order.',
};

// ---------------------------------------------------------------- 2. Calling-hours context

/** The contact's local hour and whether they can be called now (cfg.callHours, e.g. [8, 21]). */
export function localContext(c: Contact, now: number, callHours: [number, number] | null | undefined) {
  const h = localHour(now, c);
  const ok = !callHours || (h >= callHours[0] && h < callHours[1]);
  return { hour: h, zone: c.zone || null, callableNow: ok, opensInHours: ok || !callHours ? 0 : h < callHours[0] ? callHours[0] - h : 24 - h + callHours[0] };
}

// ---------------------------------------------------------------- 3. History for the active contact

export interface HistoryItem { at: number; kind: 'dial' | 'result' | 'note' | 'swap' | 'import' | 'talk'; label: string; reached?: boolean; seconds?: number }

/** One timeline for a contact from the activity log and logged talk time, newest first. */
export function contactHistory(id: string, log: readonly LogEvent[], calls: readonly { at: number; contactId: string; seconds: number }[] = [], limit = 30): HistoryItem[] {
  const out: HistoryItem[] = [];
  for (const e of log) {
    if (e.contactId !== id) continue;
    if (e.kind === 'Dial') out.push({ at: e.at, kind: 'dial', label: `Dial ${e.dials}` });
    else if (e.kind === 'Tag') out.push({ at: e.at, kind: 'result', label: tagShort(e.tag) || e.tag, reached: !!e.reach });
    else if (e.kind === 'Note') out.push({ at: e.at, kind: 'note', label: 'Note added' });
    else if (e.kind === 'Swap') out.push({ at: e.at, kind: 'swap', label: 'Number swapped' });
    else out.push({ at: e.at, kind: 'import', label: 'Added' });
  }
  for (const x of calls) if (x.contactId === id && x.seconds > 0) out.push({ at: x.at, kind: 'talk', label: 'Talked', seconds: x.seconds });
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

// ---------------------------------------------------------------- 4. Callbacks and appointments coming up

export interface ComingUp { id: string; kind: 'callback' | 'appt'; at: number; mins: number; name: string; overdue: boolean; confirmed: boolean }

/** Timed callbacks and appointments from `now - lookBackMins` to `now + withinMins`, soonest first. */
export function comingUp(contacts: readonly Contact[], now: number, withinMins = 120, lookBackMins = 30): ComingUp[] {
  const out: ComingUp[] = [];
  for (const c of contacts) {
    if (c.callAt == null) continue;
    const k = tagKind(c.tag);
    const kind = k === 'callback' ? 'callback' : k === 'scheduled' ? 'appt' : null;
    if (!kind) continue;
    if (c.holdUntil != null && c.holdUntil > now) continue;
    if (c.callAt < now - lookBackMins * 60_000 || c.callAt > now + withinMins * 60_000) continue;
    // a callback already dialed after its time is handled
    if (kind === 'callback' && c.lastDialed != null && c.lastDialed >= c.callAt) continue;
    out.push({ id: c.id, kind, at: c.callAt, mins: holdMins(c, kind), name: `${c.first} ${c.last}`.trim(), overdue: c.callAt < now,
      confirmed: kind === 'appt' && c.confirmedAt != null });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---------------------------------------------------------------- 5. Today's production against goals

export interface DayProgress {
  dials: { done: number; goal: number; pct: number };
  booked: { done: number; goal: number; pct: number };
  queue: { done: number; total: number; left: number };
  talk: { calls: number; avgSecs: number };
  connects: number; presented: number; sold: number; alp: number;
  /** Connects per dial today, 0..1; null before 20 dials (too few to read). */
  connectRate: number | null;
}
const pct = (n: number, g: number) => (g > 0 ? Math.min(1, n / g) : 0);
/** Builds the Today goal strip from useDialer's stats, the agent's goals and today's ALP. Default goals 100 dials / 3 booked (as Home). */
export function dayProgress(stats: { calls: number; avgTalk: number; left: number; total: number; done: number; dials: number; connects: number; scheduled: number; presented: number; sold: number },
  goals: { dialGoal?: number | null; bookGoal?: number | null }, alpToday: number): DayProgress {
  const dg = goals.dialGoal ?? 100, bg = goals.bookGoal ?? 3;
  return {
    dials: { done: stats.dials, goal: dg, pct: pct(stats.dials, dg) },
    booked: { done: stats.scheduled, goal: bg, pct: pct(stats.scheduled, bg) },
    queue: { done: stats.done, total: stats.total, left: stats.left },
    talk: { calls: stats.calls, avgSecs: stats.avgTalk },
    connects: stats.connects, presented: stats.presented, sold: stats.sold, alp: alpToday,
    connectRate: stats.dials >= 20 ? stats.connects / stats.dials : null,
  };
}
