// Builds the Today working list and the appointments list. This is the old Today!C5 / T5 formulas,
// rewritten step by step so each rule can be read and tested. Same filters and the same ranking.
import type { Config } from './config';
import { DEFAULT_CONFIG } from './config';
import type { Contact } from './types';
import { tagKind, tagShort } from './tags';
import { DAY_MS, localHour, md, parts, sameDay, startOfDay } from './time';
import { nextAction, callOrder, phoneToCall, whyLabel } from './schedule';

export interface TodayContext {
  now: number;
  /** When the list was last re-sorted (Order!B2). */
  snap: number;
  /** Contact IDs in the order saved at the last re-sort (Order!A). */
  savedOrder: string[];
  /** Contact IDs saved for the appointments list (Order!C). */
  savedAppts?: string[];
  /** Times of every logged Dial, per contact ID (for the time-of-day nudge). */
  dialTimes?: Map<string, number[]>;
  /** v2: ranks fresh contacts (higher first). Leave out to keep the import order. */
  freshScore?: (c: Contact) => number;
  /** v2: follow-ups set on a "Presented, not sold" form: contact ID → start of the follow-up day. */
  followUps?: Map<string, number>;
  /** George (2026-12-03): contacts that bought (a sale on record, ever) or were presented today never show on Today. */
  closed?: Set<string>;
}

export interface TodayRow {
  contact: Contact;
  why: string;
  done: boolean;
  nextAction: number | null;
  category: 1 | 2 | 3;   // 1 priority, 2 retry, 3 fresh
  /** What the row was before it was dialed ("Fresh", "New number"…), so a filter tab keeps it once done. */
  was?: string;
  /** Outside calling hours in the contact's own time zone right now: still on the list, at the bottom. */
  quiet?: 'early' | 'late';
  /** Why the rules put the row where they did (Today backend contract, 2026-12-22). Read-only: it explains the order,
   *  it never changes it. Rows the agent added by hand or from a dialing list don't have one. */
  reason?: TodayReason;
}

/** The facts behind a row's place on Today, as the rules saw them. See docs/today-backend-contracts.md. */
export interface TodayReason {
  /** Which rule brought it on: a due timed callback, the saved order, an automatic PM retry, and so on. */
  source: 'callbackDue' | 'followUp' | 'savedOrder' | 'autoPm' | 'pmRetry' | 'newNumber' | 'fresh' | 'due' | 'extra';
  /** 1 priority, 2 retry, 3 fresh (same as TodayRow.category). */
  category: 1 | 2 | 3;
  /** Call order from the rules (1 confirm, 2 callback, 2.5 follow-up, 3 no-show, 4 retry, 5 re-approach). */
  callOrder: number;
  /** Position in the order saved at the last re-sort, or null when it joined after it. */
  savedAt: number | null;
  /** A timed callback whose time has come: it goes to the very top. */
  callbackDue: boolean;
  /** Matches one of the agent's "companies first" words (My Today). */
  focusCompany: boolean;
  /** Fresh ranking score when fresh contacts are ranked by what booked before; null otherwise. */
  freshScore: number | null;
  /** Retries already dialed in this time block (the time-of-day nudge pushes them down). */
  sameBlockDials: number;
  /** Off-hours in the contact's own zone: kept at the bottom. */
  quiet: 'early' | 'late' | null;
  /** Dialed earlier today and not due, brought back because the list was re-sorted ("Extra pass"). */
  extra: boolean;
}

const ZONE_OFFSET: Record<string, number> = { ET: 0, CT: -1, MT: -2, PT: -3 };
const hourFrac = (ms: number, tz: string) => { const p = parts(ms, tz); return p.h + p.mi / 60; };
const block = (h: number) => (h >= 12 ? 1 : 0) + (h >= 15 ? 1 : 0) + (h >= 18 ? 1 : 0);

/** Stable sort by a list of keys (ascending). */
function sortBy<T>(arr: T[], ...keys: ((t: T) => number)[]): T[] {
  return arr.map((v, i) => ({ v, i })).sort((a, b) => {
    for (const k of keys) { const d = k(a.v) - k(b.v); if (d) return d; }
    return a.i - b.i;
  }).map(o => o.v);
}

/**
 * @param contacts every contact on the lists that feed Today, in list order (lists in tab order, then original row order)
 */
export function buildToday(contacts: Contact[], ctx: TodayContext, cfg: Config = DEFAULT_CONFIG): TodayRow[] {
  const { now, snap, tz } = { ...ctx, tz: cfg.tz };
  const today = startOfDay(now, tz);
  const order = new Map(ctx.savedOrder.map((id, i) => [id, i]));
  const snapToday = sameDay(snap, now, tz) && hourFrac(snap, tz) >= cfg.pmStartHour;
  const nowH = parts(now, tz).h;

  type W = { quiet?: 'early' | 'late'; c: Contact; idx: number; na: number | null; untagged: boolean; dcn: number; dco: number;
    newn: boolean; dpm: boolean; ccu: boolean; dph: boolean; ctg: 1 | 2 | 3; sbk: number; kyb: number;
    rka: number; kxa: number; kxc: number; fky: number; psn: number; done: boolean; auto: boolean; score: number; fuDay: number | null; extra: boolean;
    cbDue: boolean; pmr: boolean; tcur: number; savedAt: number | null };

  const isPm = (c: Contact, untagged: boolean) =>
    untagged && c.dials >= 1 && c.dials <= cfg.pmRetryMaxDials && c.lastDialed != null && sameDay(c.lastDialed, now, tz)
    && hourFrac(c.lastDialed, tz) < cfg.pmStartHour && c.lastDialed < snap && snapToday;
  // v2: the same second try without a re-sort. A morning no-answer comes back on its own after the PM start hour.
  const afterPm = hourFrac(now, tz) >= cfg.pmStartHour;
  const isAutoPm = (c: Contact, untagged: boolean) =>
    cfg.autoPmRetry && afterPm && untagged && c.dials >= 1 && c.dials <= cfg.pmRetryMaxDials && c.lastDialed != null
    && sameDay(c.lastDialed, now, tz) && hourFrac(c.lastDialed, tz) < cfg.pmStartHour && c.callAt == null;

  // 1. Who is on the list
  const picked: W[] = [];
  contacts.forEach((c, idx) => {
    if (c.holdUntil != null && c.holdUntil > now) return;   // paused or resting by the agent
    // George (2026-12-03): sold, presented today and no-showed today stay off Today, re-sort or not
    const k0 = tagKind(c.tag);
    if (k0 === 'sold' || ctx.closed?.has(c.id)) return;
    if (k0 === 'noshow' && new RegExp(`(^|[^0-9])${md(now, tz)}: No-showed`).test(c.notes)) return;
    const untagged = tagKind(c.tag) === 'none';
    const lstd = c.lastDialed ?? 0;
    const auto = isAutoPm(c, untagged);
    const wkd = c.lastDialed != null && sameDay(c.lastDialed, now, tz) && c.lastDialed >= snap && !auto;
    const inord = order.has(c.id);
    const pmr = isPm(c, untagged) || auto;
    const frsh = untagged && c.dials === 0;
    const na = nextAction(c, now, cfg);
    const nxtd = na != null && na <= today;
    const ctc = cfg.catchUpHours != null && untagged && c.dials >= 1 && c.dials <= cfg.catchUpMaxDials
      && (now - lstd) / 3_600_000 >= cfg.catchUpHours && (c.callAt ?? 0) <= now;
    // v2: a presented contact comes back on its follow-up day; a no-answer brings it back the next day, up to
    // cfg.followUpTries calls, then it drops off (George, 2026-11-26)
    const fuDay = tagKind(c.tag) === 'presented' ? ctx.followUps?.get(c.id) : undefined;
    const fu = fuDay != null && fuDay <= today && (((c.followUpTries ?? 0) < cfg.followUpTries
      && (c.lastDialed == null || c.lastDialed < fuDay || c.lastDialed < today)) || (wkd && inord));
    // George (2026-11-28): a booked contact leaves Today right away, even one booked from Today, so nobody calls
    // them again by accident. They are called from the Appointments tab.
    if (tagKind(c.tag) === 'scheduled') return;
    // George (2026-12-01): a callback set for a time stays off Today until that time, then goes to the very top
    const cbTimed = tagKind(c.tag) === 'callback' && c.callAt != null;
    if (cbTimed && c.callAt! > now && !(wkd && inord)) return;
    const cbDue = cbTimed && c.callAt! <= now && !(c.lastDialed != null && c.lastDialed >= c.callAt!);
    const due = nxtd || frsh || (wkd && inord) || pmr || ctc || fu;
    const callable = (tagKind(c.tag) !== 'scheduled' && callOrder(c, cfg) != null || fu) && phoneToCall(c) !== '' && !c.optOut;
    // George (2026-12-07): "always bring back callable leads any time someone re-sorts". Anyone callable who isn't due
    // (a no-answer from earlier today, a retry days out) still goes on the list, after everyone who is due.
    const extra = !due && callable && (untagged || (k0 === 'callback' && (c.callAt ?? 0) <= now))
      && (c.callAt ?? 0) <= now && !(c.lastDialed != null && c.lastDialed >= snap);
    if (!((due || extra) && (callable || (wkd && inord)))) return;
    // v2: calling hours in the contact's own time zone. George (2026-11-27): Today is always built, so someone
    // outside their hours stays on the list, greyed and at the bottom, instead of the list going empty at night.
    let quiet: 'early' | 'late' | undefined;
    if (cfg.callHours && !(wkd && inord)) { const h = localHour(now, c); quiet = h < cfg.callHours[0] ? 'early' : h >= cfg.callHours[1] ? 'late' : undefined; }

    const dco = fu ? 2.5 : callOrder(c, cfg) ?? 5;   // follow-ups go right after callbacks
    const dwv = c.newNumberMark ?? -1;
    // George (2026-11-27): a number found for someone never dialed (mark 0) is Fresh, not New number
    const newn = untagged && dwv > 0 && Number.isInteger(dwv) && c.dials < dwv + cfg.newNumberPriorityDials;
    const dpm = pmr;
    const ccu = untagged && c.dials >= 1 && na != null && na > today && lstd < snap && !dpm;
    const dph = untagged && c.dials > 0 && c.lastDialed == null;
    const ctg: 1 | 2 | 3 = dco <= 3 || newn ? 1 : untagged && c.dials === 0 && dco === 4 ? 3 : 2;
    const sbk = dco <= 3 ? dco : newn ? 4 : dpm ? 4.5 : dco === 5 ? 6 : dph ? 5.5 : 5;
    let tcur = 0;
    if (ctg === 2 && cfg.timeOfDayNudge) {
      const off = ZONE_OFFSET[c.zone] ?? 0;
      const cur = block(nowH + off);
      for (const t of ctx.dialTimes?.get(c.id) ?? []) if (block(parts(t, tz).h + off) === cur) tcur++;
    }
    const kyb = ctg === 2 ? c.dials + 100 * (ccu ? 1 : 0) + cfg.timeOfDayNudge * tcur : 0;
    picked.push({ c, idx, na, untagged, dcn: c.dials, dco, newn, dpm, ccu, dph, ctg, sbk, kyb,
      rka: 0, kxa: 0, kxc: 0, fky: 0, psn: cbDue ? -1_000_000 + (c.callAt! - now) / 60_000 : order.get(c.id) ?? 100000, auto, fuDay: fu ? fuDay! : null,
      done: c.lastDialed != null && c.lastDialed > 0 && c.lastDialed >= snap && !auto && !cbDue,
      score: ctg === 3 && ctx.freshScore ? ctx.freshScore(c) : 1, quiet, extra,
      cbDue, pmr, tcur, savedAt: order.get(c.id) ?? null });
  });
  // v2: automatic PM retries go next up: just before the first contact in the saved order not yet dialed
  const open = picked.filter(w => !w.done && !w.auto && w.psn < 100000).map(w => w.psn);
  const nextUp = (open.length ? Math.min(...open) : 100000) - 0.5;
  for (const w of picked) if (w.auto) w.psn = nextUp;

  // 2. Rank fresh contacts within their state so the states take turns
  const a = sortBy(picked, w => w.ctg, w => (w.ctg === 3 ? -w.score : 0));
  const seen = new Map<string, number>();
  for (const w of a) {
    const k = w.ctg + '|' + w.c.list;
    const r = seen.get(k) ?? 0;
    w.rka = r; seen.set(k, r + 1);
    w.kxa = w.ctg === 3 ? w.rka : w.sbk;
    w.kxc = w.ctg === 3 ? (ctx.freshScore ? -w.score : w.idx) : (w.c.callAt ?? w.na ?? Number.MAX_SAFE_INTEGER);
  }
  // 3. Order inside each category, then mix retries and fresh contacts by the fresh share
  // the agent's "companies first" (My Today, George 2026-11-27): inside retries and inside fresh, those companies lead
  const focus = (cfg.focusCompanies ?? []).map(f => f.toLowerCase().trim()).filter(Boolean);
  const isFocus = (w: { c: Contact; ctg: number }) => w.ctg !== 1 && focus.length > 0 && focus.some(f => `${w.c.company} ${w.c.job}`.toLowerCase().includes(f));
  const b = sortBy(a, w => w.ctg, w => (isFocus(w) ? 0 : 1), w => w.kxa, w => w.kyb, w => w.kxc);
  const share = cfg.freshShareByBlock ? cfg.freshShareByBlock[block(nowH)] : cfg.freshShare;
  const shr = Math.min(Math.max(share, 0.05), 0.95);
  const rk = new Map<number, number>();
  for (const w of b) {
    const r = (rk.get(w.ctg) ?? 0) + 1; rk.set(w.ctg, r);
    w.fky = w.ctg === 1 ? r - 1_000_000 : w.ctg === 2 ? r / (1 - shr) : r / shr;
  }
  for (const w of b) if (w.extra) w.fky += 1e9;   // extras after everyone due
  // 4. The saved order wins; contacts added since go after it
  const c = sortBy(b, w => (w.quiet ? 1 : 0), w => w.psn, w => w.fky).slice(0, Math.min(cfg.listSize, 1000));   // George 2026-11-27: agents may go past 200

  return c.map(w => {
    const done = w.done;
    const was = done && w.untagged && w.c.dials === 1 && w.c.newNumberMark == null ? 'Fresh'   // its first dial was this pass
      : w.c.status === 'Backup' && w.untagged ? 'New Number-backup'
      : w.newn ? 'New number'
      : w.fuDay != null ? 'Follow-up'
      : w.dpm ? 'PM retry'
      : w.ctg === 3 ? 'Fresh'
      : w.extra ? 'Extra pass'
      : whyLabel(w.c, now, cfg);
    const why = done ? 'DONE TODAY - ' + tagShort(w.c.tag)
      : w.c.status === 'Backup' && w.untagged ? 'New Number-backup'
      : w.newn ? 'New number'
      : w.fuDay != null ? (w.c.followUpTries ? `Follow-up · try ${w.c.followUpTries + 1} of ${cfg.followUpTries}` : w.fuDay < today ? `Follow-up · ${md(w.fuDay, tz)}` : 'Follow-up')
      : w.dpm ? 'PM retry'
      : w.ctg === 3 ? 'Fresh'
      : w.extra ? 'Extra pass'
      : whyLabel(w.c, now, cfg);
    const source: TodayReason['source'] = w.cbDue ? 'callbackDue' : w.fuDay != null ? 'followUp' : w.auto ? 'autoPm' : w.pmr ? 'pmRetry'
      : w.extra ? 'extra' : w.newn ? 'newNumber' : w.ctg === 3 ? 'fresh' : w.savedAt != null ? 'savedOrder' : 'due';
    const reason: TodayReason = { source, category: w.ctg, callOrder: w.dco, savedAt: w.savedAt, callbackDue: w.cbDue, focusCompany: isFocus(w),
      freshScore: w.ctg === 3 && ctx.freshScore ? w.score : null, sameBlockDials: w.tcur, quiet: w.quiet ?? null, extra: w.extra };
    return { contact: w.c, why, was, done, nextAction: w.na, category: w.ctg, ...(w.quiet ? { quiet: w.quiet } : {}), reason };
  });
}

export interface ApptRow { contact: Contact; status: string; called: boolean }

/** Appointments to confirm or close out, and called-into contacts waiting for a result (old Today!T5). */
export function buildAppointments(contacts: Contact[], ctx: TodayContext, cfg: Config = DEFAULT_CONFIG): ApptRow[] {
  const { now, snap } = ctx;
  const tz = cfg.tz;
  const today = startOfDay(now, tz);
  const saved = new Map((ctx.savedAppts ?? []).map((id, i) => [id, i]));
  const rows = contacts.filter(c => {
    const k = tagKind(c.tag);
    const sch = k === 'scheduled' && (c.callAt ?? 0) < today + 2 * DAY_MS;
    const wkd = c.lastDialed != null && c.lastDialed > 0 && c.lastDialed >= snap;
    return sch || k === 'calledInto' || (wkd && saved.has(c.id));
  });
  const sorted = sortBy(rows,
    c => tagKind(c.tag) === 'calledInto' ? 0 : saved.get(c.id) ?? 100000,
    c => c.callAt ?? Number.MAX_SAFE_INTEGER);
  return sorted.slice(0, 40).map(c => {
    const called = c.lastDialed != null && c.lastDialed > 0 && c.lastDialed >= snap;
    let status: string;
    if (tagKind(c.tag) === 'calledInto') status = 'How did it go? Mark Sold, Presented or No-show';
    else {
      const pre = called ? 'CALLED - ' : '';
      if (c.callAt != null) {
        const conf = c.confirmedAt != null && c.confirmedAt >= today;        // confirmed today
        status = pre + (c.callAt < now ? 'Did they show?'
          : startOfDay(c.callAt, tz) > today ? (conf ? 'Confirmed for tomorrow' : 'Confirm for tomorrow')
          : conf && cfg.confirmMorningOf ? 'Confirmed today' : 'Confirm today');
      } else status = pre + (c.lastDialed != null && c.lastDialed >= snap ? 'Closed out' : 'No calendar time - check');
    }
    return { contact: c, status, called };
  });
}

/** The saved order after a change to one contact: a contact that filled in on Today after the last re-sort joins it
 *  when it gets dialed, so it stays on the list as done instead of vanishing (George, 2026-11-28, Gracie stuck at 197). */
export function joinOrder(order: string[], id: string, before: number | null | undefined, after: number | null | undefined, onToday: Set<string>): string[] {
  const dialed = after != null && after > 0 && after !== before;
  return dialed && onToday.has(id) && !order.includes(id) ? [...order, id] : order;
}
