// The one Production queue (T-030, private preview). It joins the deals with their MOD cases, and the Production page, the
// Today notice and the Home summary all read the same result, so they can't disagree. Today never gets a task of its own.
// Plain data in, plain data out. Nothing here reads a source, stores or sends anything.
import {
  byUrgency, counts, creditMonths, creditTotal, dealItems, dueFromDay, dueWarning, history, isOpen, ownDeals, reviewAll, FLAG_TEXT, SOURCE_LABEL,
  type ActionItem, type Deal, type HistoryRow, type QueueItem, type Review, type SourceCheck, type SourceId,
} from './deals';
import { modEntry, standing, STATUS_MAX_AGE, type HeldEvidence, type ModBoard, type ModCase, type ModEntry } from './modWorkflow';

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

export function buildDesk(p: { deals: Deal[]; board: ModBoard; sources: SourceCheck[]; agentId: string; now: number; startOfToday: number; tz: string }): Desk {
  const { board, now, startOfToday, tz } = p, own = ownDeals(p.deals, p.agentId);
  const sources = p.sources.map(s => sourceHealth(s, now));
  const mods = new Map<string, ModOnDeal[]>(), checks: CheckItem[] = [];
  const cases = board.agentId === p.agentId ? board.cases : [];
  const deals = own.deals.map(d => {
    const mine = cases.filter(c => belongs(c, d)).map(c => ({ board: c, entry: modEntry(board, c, now) }));
    mods.set(d.id, mine);
    // The MOD module's answer replaces any plain row for the same MOD.
    const ids = new Set(mine.map(m => m.board.modId));
    return { ...d, actions: [...d.actions.filter(a => a.kind !== 'mod' || !ids.has(a.id)), ...mine.map(m => modAction(m.board, m.entry, tz))] };
  });
  for (const d of deals) {
    for (const { entry } of mods.get(d.id)!) if (entry.stage === 'cleared' && entry.review.length)
      checks.push({ id: `${d.id}|${entry.modId}`, deal: d, modId: entry.modId, title: `MOD ${entry.modId} was cleared, but there is something newer`, detail: entry.review.map(h => h.detail).join(' ') });
    for (const f of d.flags ?? []) if (d.actions.some(a => a.id === f.id && !isOpen(a)))
      checks.push({ id: `${d.id}|${f.id}|${f.reason}`, deal: d, modId: null, title: 'A cleared item has a newer version', detail: FLAG_TEXT[f.reason] });
  }
  for (const c of cases) if (!deals.some(d => belongs(c, d)))
    checks.push({ id: c.id, deal: null, modId: c.modId, title: `MOD ${c.modId} has no matching deal`, detail: 'The policy, application, writer and insured have to match one deal exactly.' });
  if (board.agentId === p.agentId) board.held.forEach((h, i) => checks.push(heldCheck(h, i)));

  const items = deals.map(d => dealItems(d, sources, startOfToday, tz));
  const queue = items.flatMap(x => x.todo).sort(byUrgency);
  return {
    deals, rejected: own.rejected, reviews: reviewAll(deals, p.agentId), sources, mods, checks, months: creditMonths(deals),
    queue, dated: queue.filter(i => i.action.dueAt != null), undated: queue.filter(i => i.action.dueAt == null), waiting: items.flatMap(x => x.waiting).sort(byUrgency),
  };
}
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
  /** `clear` is only used when every source that could hold an action was read lately. Otherwise zero is `unsure`. */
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
  const behind = d.sources.filter(s => DEADLINE_SOURCES.includes(s.source) && s.health !== 'ok').map(s => ({ source: s.source, health: s.health, checkedAt: s.checkedAt }));
  const waitingDue = d.waiting.filter(dueWarning).length, open = counts(d.queue), next = d.queue[0] ?? null;
  const state = overdue ? 'overdue' : dueToday ? 'today' : open.actions ? 'later' : behind.length ? 'unsure' : 'clear';
  const title = overdue || dueToday ? [overdue && `${overdue} overdue`, dueToday && `${dueToday} due today`].filter(Boolean).join(', ')
    : open.actions ? `Nothing due today. ${plural(open.actions, 'item')} open` : behind.length ? 'Nothing open in what was last read' : 'Nothing needs you';
  const detail = [behind.map(b => `${SOURCE_LABEL[b.source]} ${BEHIND[b.health]}`).join(', '), waitingDue && `${waitingDue} waiting on the carrier near the deadline`, d.checks.length && `${plural(d.checks.length, 'thing')} to check`]
    .filter(Boolean).join(' \u00b7 ');
  // A deep link opens the narrowest list that still shows everything due now.
  const due = d.queue.filter(i => i.urgency === 'overdue' || i.urgency === 'today'), kinds = new Set(due.map(filterFor));
  const filter: ProductionFilter = kinds.size === 1 ? [...kinds][0] : open.actions ? 'action' : d.waiting.length ? 'waiting' : d.checks.length ? 'check' : 'action';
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
