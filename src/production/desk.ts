// The one Production queue (T-030, private preview). It joins the deals with their MOD cases, and the Production page, the
// Today notice and the Home summary all read the same result, so they can't disagree. Today never gets a task of its own.
// Plain data in, plain data out. Nothing here reads a source, stores or sends anything.
import {
  byUrgency, counts, creditMonths, creditTotal, daysApart, dealItems, dueFromDay, dueWarning, history, isOpen, ownDeals, reviewAll, sameItem, FLAG_TEXT, SOURCE_APPS, SOURCE_LABEL,
  type ActionItem, type Deal, type Flag, type HistoryRow, type QueueItem, type Review, type SourceCheck, type SourceId,
} from './deals';
import { modEntry, standing, STATUS_MAX_AGE, type HeldEvidence, type ModBoard, type ModCase, type ModEntry, type Hold } from './modWorkflow';

export type ProductionFilter = 'action' | 'notes' | 'mods' | 'approved' | 'posted' | 'waiting' | 'check' | 'all';

/** Something odd that isn't an action yet: newer after clearance, or evidence that fits no policy. */
export interface CheckItem { id: string; deal: Deal | null; modId: string | null; title: string; detail: string }

export interface ModOnDeal { entry: ModEntry; board: ModCase }
export interface Desk {
  deals: Deal[]; rejected: number; reviews: Map<string, Review>; sources: SourceHealth[];
  /** With a due date, then without. Together they are the queue. */
  dated: QueueItem[]; undated: QueueItem[]; queue: QueueItem[]; waiting: QueueItem[]; checks: CheckItem[];
  mods: Map<string, ModOnDeal[]>; months: ReturnType<typeof creditMonths>;
}

// ---------- Sources ----------

export type Health = 'ok' | 'stale' | 'login' | 'never';
export interface SourceHealth extends SourceCheck { health: Health }
/** PROPOSED. A good check older than a day is called stale. */
export const STALE_AFTER = STATUS_MAX_AGE;
export function sourceHealth(s: SourceCheck, now: number): SourceHealth {
  const health: Health = s.state === 'login' ? 'login' : s.state === 'never' || s.checkedAt == null ? 'never' : now - s.checkedAt > STALE_AFTER ? 'stale' : 'ok';
  return { ...s, health };
}
/** A source nobody handed over was not checked. It is listed that way, so a gap can't pass for a good reading. */
const notRead = (source: SourceId): SourceHealth => ({ source, checkedAt: null, state: 'never', health: 'never' });
const withGaps = (xs: SourceHealth[]) => [...xs, ...SOURCE_APPS.flatMap(a => a.sections).filter(id => !xs.some(x => x.source === id)).map(notRead)];

// ---------- MODs onto their deals ----------

/** A MOD goes on a deal only when agent, account, writer, application, policy number and insured all match. */
const belongs = (c: ModCase, d: Deal) => c.link.agentId === d.agentId && c.link.accountId === d.accountId && c.link.writerId === d.writerId
  && c.link.applicationId === d.appNumber && c.link.policyNumber === d.policyNumber && tidy(c.link.insured) === tidy(d.insured);
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** One MOD as a queue row. Everything about where it stands comes from the MOD module, so there is one answer. */
function modAction(c: ModCase, e: ModEntry, tz: string): ActionItem {
  const s = standing(c), first = Math.min(...c.rows.map(r => r.issuedAt ?? r.seenAt)), seenAt = Math.max(...c.rows.map(r => r.seenAt));
  const last = [...c.handled.map(h => h.at), ...c.attempts.filter(a => a.receipt).map(a => a.receipt!.at)].sort((a, b) => b - a)[0] ?? seenAt;
  return {
    id: c.modId, kind: 'mod', source: 'mods', openedAt: first, dueAt: dueFromDay(e.completeBy, tz), seenAt, summary: s.row.summary, next: e.next, revision: s.revision,
    clearedAt: s.closed ? s.clearedAt : null, missingSince: e.missingSince, respondedAt: e.stage === 'draft' || e.stage === 'approved' ? c.drafts.at(-1)?.at ?? null : null,
    handled: e.stage === 'waiting' ? { at: last, by: c.link.agentId, note: 'finished on the carrier\u2019s side', revision: s.revision } : null,
  };
}

const hold = (code: string, detail: string): Hold => ({ code, detail });
/** Codes for a MOD the deal and the MOD list disagree about. */
const STALE_LIST = 'listStillOpen', NEWER_ON_DEAL = 'newerOnDeal';

/**
 * One MOD, joined with the deal's own copy of it. The MOD list's answer is used, except that it can't quietly undo a
 * clearance or drop a newer version or an earlier deadline the deal already had. Whatever doesn't agree is shown.
 */
function joinMod(d: Deal, c: ModCase, e: ModEntry, tz: string): { entry: ModEntry; action: ActionItem; flags: Flag[] } {
  const action = modAction(c, e, tz), own = d.actions.find(a => a.kind === 'mod' && a.id === c.modId), s = standing(c), same = { entry: e, action, flags: [] };
  if (!own) return same;
  const rev = own.revision ?? null, at = own.clearedAt;
  if (at && !s.closed) {
    // Only a later carrier decision, or a version that was already out when this cleared, keeps it open.
    const decided = c.outcomes.some(o => o.kind !== 'cleared' && !!o.evidenceRef.trim() && o.effectiveAt != null && o.effectiveAt > at && (rev == null || (o.revision ?? 0) >= rev));
    const alreadyOut = rev != null && (s.revision ?? 0) > rev && s.row.issuedAt != null && s.row.issuedAt <= at;
    if (decided || alreadyOut) return same;
    const newer = rev != null && (s.revision ?? 0) > rev;
    const detail = newer ? `The MOD list shows version ${s.revision}, and version ${rev} was cleared. Ask if the carrier wants something new.` : 'The clearance is kept. Check the MOD list the next time it is read.';
    return { entry: { ...e, stage: 'cleared', next: 'Check why the MOD list still shows it', review: [...e.review, hold(newer ? 'newerRowAfterClearance' : STALE_LIST, detail)] },
      action: { ...action, next: own.next, clearedAt: at, handled: null, respondedAt: null }, flags: [] };
  }
  if (!at && s.closed && (rev != null && s.revision != null ? rev > s.revision : own.openedAt > s.clearedAt!))
    return { ...same, entry: { ...e, next: 'Check the newer information', review: [...e.review, hold(NEWER_ON_DEAL, `The deal lists a newer version${rev ? ` (${rev})` : ''} than the one that was cleared.`)] } };
  if (!at && !s.closed) {
    const early = own.dueAt != null && (action.dueAt == null || daysApart(action.dueAt, own.dueAt, tz) < 0);
    const differ = (rev != null && rev > (s.revision ?? 0)) || (own.dueAt != null && action.dueAt != null && daysApart(action.dueAt, own.dueAt, tz) !== 0);
    // An older version's deadline is history, not a disagreement.
    if ((early || differ) && !(rev != null && s.revision != null && rev < s.revision)) return { entry: e, action: { ...action, dueAt: early ? own.dueAt : action.dueAt }, flags: [{ id: c.modId, source: 'mods', kind: 'mod', reason: 'conflictingRows' }] };
  }
  return same;
}

export function buildDesk(p: { deals: Deal[]; board: ModBoard; sources: SourceCheck[]; agentId: string; now: number; startOfToday: number; tz: string }): Desk {
  const { board, now, startOfToday, tz } = p, own = ownDeals(p.deals, p.agentId);
  const sources = withGaps(p.sources.map(s => sourceHealth(s, now)));
  const mods = new Map<string, ModOnDeal[]>(), checks: CheckItem[] = [];
  const cases = board.agentId === p.agentId ? board.cases : [];
  // A MOD that fits two deals goes to neither. Guessing would put one client's work on another's case.
  const homes = new Map(cases.map(c => [c, own.deals.filter(d => belongs(c, d))]));
  const deals = own.deals.map(d => {
    const mine = cases.filter(c => homes.get(c)!.length === 1 && homes.get(c)![0] === d).map(c => ({ board: c, ...joinMod(d, c, modEntry(board, c, now), tz) }));
    mods.set(d.id, mine.map(({ board: b, entry }) => ({ board: b, entry })));
    const ids = new Set(mine.map(m => m.board.modId)), flags = [...(d.flags ?? []).filter(f => f.kind !== 'mod' || !ids.has(f.id)), ...mine.flatMap(m => m.flags)];
    return { ...d, actions: [...d.actions.filter(a => a.kind !== 'mod' || !ids.has(a.id)), ...mine.map(m => m.action)], ...(d.flags || flags.length ? { flags } : {}) };
  });
  for (const d of deals) {
    for (const { entry } of mods.get(d.id)!) if (entry.stage === 'cleared' && entry.review.length)
      checks.push({ id: `${d.id}|${entry.modId}`, deal: d, modId: entry.modId, title: `MOD ${entry.modId} was cleared, but ${entry.review.some(h => h.code === STALE_LIST) ? 'the MOD list still shows it open' : 'there is something newer'}`, detail: entry.review.map(h => h.detail).join(' ') });
    for (const f of d.flags ?? []) if (d.actions.some(a => sameItem(a, f) && !isOpen(a)))
      checks.push({ id: `${d.id}|${f.source}|${f.kind}|${f.id}|${f.reason}`, deal: d, modId: null, title: 'A cleared item has a newer version', detail: FLAG_TEXT[f.reason] });
  }
  for (const [c, fits] of homes) if (fits.length !== 1) {
    const by = standing(c).row.completeBy, due = by ? ` Complete by ${dayText(by)}.` : '';
    checks.push(fits.length ? { id: c.id, deal: null, modId: c.modId, title: `MOD ${c.modId} fits more than one deal`, detail: `${fits.length} deals for ${c.link.insured} have the same application, policy and writer, so it is on neither. Find out which one it belongs to.${due}` }
      : { id: c.id, deal: null, modId: c.modId, title: `MOD ${c.modId} has no matching deal`, detail: `The policy, application, writer and insured have to match one deal exactly.${due}` });
  }
  if (board.agentId === p.agentId) board.held.forEach((h, i) => checks.push(heldCheck(h, i)));

  const items = deals.map(d => dealItems(d, sources, startOfToday, tz));
  const queue = items.flatMap(x => x.todo).sort(byUrgency);
  return {
    deals, rejected: own.rejected, reviews: reviewAll(deals, p.agentId), sources, mods, checks, months: creditMonths(deals),
    queue, dated: queue.filter(i => i.action.dueAt != null), undated: queue.filter(i => i.action.dueAt == null), waiting: items.flatMap(x => x.waiting).sort(byUrgency),
  };
}
const dayText = (day: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const heldCheck = (h: HeldEvidence, i: number): CheckItem => ({ id: `held-${i}`, deal: null, modId: h.evidence.modId,
  title: `${h.evidence.type === 'row' ? 'A MOD' : 'A MOD decision'} could not be matched`, detail: h.holds.map(x => x.detail).join(' ') });

// ---------- Filters ----------

const NOTES = ['salesNote', 'questionnaire', 'uwFollowUp', 'eapp', 'delivery'];
export const inFilter = (f: ProductionFilter) => (i: QueueItem): boolean =>
  f === 'action' ? true : f === 'notes' ? NOTES.includes(i.action.kind) : f === 'mods' ? i.action.kind === 'mod' || i.action.kind === 'conservation' : f === 'approved' ? i.action.kind === 'icmCheck' : false;
export const filterFor = (i: QueueItem): ProductionFilter => (['notes', 'mods', 'approved'] as const).find(f => inFilter(f)(i)) ?? 'action';

/** Posted credit for one ICM month. */
export function monthTotal(deals: Deal[], month: string) {
  return deals.reduce((t, d) => { const c = creditTotal(d, month); return { gross: t.gross + c.gross, net: t.net + c.net }; }, { gross: 0, net: 0 });
}

// ---------- What Today and Home show ----------

/** Where a tap on Today or Home lands. */
export interface ProductionTarget { filter: ProductionFilter; dealId?: string; modId?: string }

export interface ProductionSummary {
  /** `clear` is only used when every source that could hold an action was read lately and nothing is left to check. Otherwise zero is `unsure`. */
  state: 'overdue' | 'today' | 'later' | 'clear' | 'unsure';
  overdue: number; dueToday: number; open: { actions: number; policies: number }; openMods: number;
  waiting: number; waitingDue: number; checks: number;
  next: QueueItem | null; behind: { source: SourceId; health: Health; checkedAt: number | null }[];
  title: string; detail: string; target: ProductionTarget;
}

/** Sources that hold work with a deadline. */
const DEADLINE_SOURCES: SourceId[] = ['aws', 'mods'];
const BEHIND: Record<Health, string> = { ok: '', stale: 'not checked today', login: 'needs sign-in', never: 'not checked yet' };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function productionSummary(d: Desk): ProductionSummary {
  const overdue = d.queue.filter(i => i.urgency === 'overdue').length, dueToday = d.queue.filter(i => i.urgency === 'today').length;
  const behind = DEADLINE_SOURCES.flatMap(id => { const read = d.sources.filter(s => s.source === id); return read.length ? read.filter(s => s.health !== 'ok') : [notRead(id)]; }).map(s => ({ source: s.source, health: s.health, checkedAt: s.checkedAt }));
  const waitingDue = d.waiting.filter(dueWarning).length, open = counts(d.queue), next = d.queue[0] ?? null;
  const state = overdue ? 'overdue' : dueToday ? 'today' : open.actions ? 'later' : behind.length || d.checks.length ? 'unsure' : 'clear';
  const title = overdue || dueToday ? [overdue && `${overdue} overdue`, dueToday && `${dueToday} due today`].filter(Boolean).join(', ')
    : open.actions ? `Nothing due today. ${plural(open.actions, 'item')} open` : behind.length ? 'Nothing open in what was last read' : d.checks.length ? 'Nothing open, but something needs a look' : 'Nothing needs you';
  const detail = [behind.map(b => `${SOURCE_LABEL[b.source]} ${BEHIND[b.health]}`).join(', '), waitingDue && `${waitingDue} waiting on the carrier near the deadline`, d.checks.length && `${plural(d.checks.length, 'thing')} to check`]
    .filter(Boolean).join(' \u00b7 ');
  // A deep link opens the narrowest list that still shows everything due now.
  const due = d.queue.filter(i => i.urgency === 'overdue' || i.urgency === 'today'), kinds = new Set(due.map(filterFor));
  const filter: ProductionFilter = kinds.size === 1 ? [...kinds][0] : open.actions ? 'action' : d.checks.length ? 'check' : d.waiting.length ? 'waiting' : 'action';
  return { state, overdue, dueToday, open, openMods: d.queue.filter(i => i.action.kind === 'mod').length, waiting: d.waiting.length, waitingDue, checks: d.checks.length, next, behind, title, detail, target: { filter } };
}
export const targetFor = (i: QueueItem): ProductionTarget => ({ filter: filterFor(i), dealId: i.deal.id, ...(i.action.kind === 'mod' ? { modId: i.action.id } : {}) });

// ---------- MOD history for the case view ----------

/** One timeline for the case view, oldest first. The MOD steps come from the MOD module, so nothing shows twice. */
export function caseHistory(d: Deal, mods: ModOnDeal[]): HistoryRow[] {
  const ids = new Set(mods.map(m => m.board.modId));
  const plain = { ...d, actions: d.actions.map(a => (a.kind === 'mod' && ids.has(a.id) ? { ...a, summary: `${a.id}: ${a.summary}`, respondedAt: null, handled: null } : a)) };
  return [...history(plain), ...modHistory(mods)].sort((a, b) => a.at - b.at);
}

/** Every step on the MODs of one deal: letter, versions, approvals, attempts, receipts and carrier decisions. */
function modHistory(mods: ModOnDeal[]): HistoryRow[] {
  const rows: HistoryRow[] = [];
  const add = (at: number, source: SourceId, text: string, seenAt = at) => rows.push({ at, seenAt, source, text });
  const STEP = { arc: 'ARC delivery', impactNote: 'Impact note' };
  for (const { board: c } of mods) {
    const m = `MOD ${c.modId}`;
    for (const l of c.letters) add(l.receivedAt, 'mods', `${m} \u00b7 letter saved, version ${l.fields.revision}`);
    for (const d of c.drafts) add(d.at, 'dispatch', `${m} \u00b7 ${STEP[d.step]} draft ${d.version} saved`);
    for (const a of c.approvals) add(a.at, 'dispatch', `${m} \u00b7 you approved ${STEP[a.step]} draft ${a.version}`);
    for (const a of c.attempts) {
      add(a.startedAt, 'dispatch', `${m} \u00b7 ${STEP[a.step]} started by you, outside Dispatch`);
      if (a.receipt) add(a.receipt.at, a.step === 'arc' ? 'arc' : 'mods', `${m} \u00b7 ${STEP[a.step]} confirmed, ${a.receipt.confirmationId} (not clearance)`);
      if (a.finding) add(a.finding.at, 'dispatch', `${m} \u00b7 checked: ${STEP[a.step]} did not go through`);
    }
    for (const h of c.rt99) add(h.at, 'dispatch', `${m} \u00b7 RT99 figures compared`);
    for (const h of c.handled) add(h.at, 'dispatch', `${m} \u00b7 you finished the ${h.document === 'rt99' ? 'RT99' : 'signed documents'} (not clearance)`);
    for (const h of c.amountChecks) add(h.at, 'dispatch', `${m} \u00b7 changed amount settled`);
    for (const o of c.outcomes) if (o.effectiveAt != null && o.kind !== 'cleared') add(o.effectiveAt, 'mods', `${m} \u00b7 carrier ${o.kind === 'denied' ? 'turned it down' : 'asked for a correction'}`, o.seenAt);
  }
  return rows;
}
