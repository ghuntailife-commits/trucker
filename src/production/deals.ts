// Production deal tracking (T-030, private preview, 2026-12-24). One deal = one insured's policy from a Dispatch sale.
// Each milestone needs its own evidence from its own source, and missing evidence is "unknown", never assumed.
// Rules come from POLICY_LIFECYCLE.md, PRODUCTION_WORKFLOWS.md and PRODUCTION_DELIVERY.md on docs/dispatch-shared-context:
//   Written → Submitted → AWS sales notes cleared → SGA approved → ICM upload → posted credit.
//   MODS and Conservation can open after credit and never change credit by themselves.
//   A questionnaire request usually comes from an AWS sales note, but a sales note is not always a questionnaire.
// Everything here is plain data in, plain data out, so a real source can replace the fictional one later.
import { settleRows, type SettleReason } from './modWorkflow';
import { parts, zoned } from '../rules/time';

export type SourceId = 'dispatch' | 'aws' | 'icm' | 'mods' | 'reports' | 'arc';
export const SOURCE_LABEL: Record<SourceId, string> = { dispatch: 'Dispatch', aws: 'AWS', icm: 'ICM', mods: 'MODS', reports: 'Reports', arc: 'ARC' };
/** Impact is one app with several sections. Each section is read, and goes stale, on its own. */
export const SOURCE_APPS: { app: string; sections: SourceId[] }[] = [{ app: 'ICM', sections: ['icm'] }, { app: 'Impact', sections: ['aws', 'mods', 'reports', 'arc'] }];

/**
 * How current one source is for this agent. 'login' = the last check hit a sign-in screen.
 * `covers` is the span of dates the last good check really read. A check is only proof about dates inside it.
 */
export interface SourceCheck { source: SourceId; checkedAt: number | null; state: 'ok' | 'login' | 'never'; covers?: { from: number; to: number } | null }

export type StageId = 'written' | 'submitted' | 'awsCleared' | 'sgaApproved' | 'icmUploaded' | 'posted';
export const STAGES: { id: StageId; label: string; source: SourceId }[] = [
  { id: 'written', label: 'Written', source: 'dispatch' },
  { id: 'submitted', label: 'Submitted', source: 'aws' },
  { id: 'awsCleared', label: 'AWS notes cleared', source: 'aws' },
  { id: 'sgaApproved', label: 'SGA approved', source: 'aws' },
  { id: 'icmUploaded', label: 'ICM upload', source: 'icm' },
  { id: 'posted', label: 'Posted credit', source: 'icm' },
];

/** One dated fact from one source. `at` = when it happened, `seenAt` = when we saw it. */
export interface Evidence { stage: StageId; at: number; seenAt: number; source: SourceId }

export type ActionKind = 'salesNote' | 'questionnaire' | 'conservation' | 'mod' | 'uwFollowUp' | 'eapp' | 'delivery' | 'icmCheck';
export const ACTION_LABEL: Record<ActionKind, string> = {
  salesNote: 'AWS sales note', questionnaire: 'Questionnaire request', conservation: 'Conservation', mod: 'MOD',
  uwFollowUp: 'Underwriter follow-up', eapp: 'eApp follow-up', delivery: 'Delivery requirement', icmCheck: 'ICM check',
};
/** Lower = more urgent when two items are due at the same time (George's priority: sales notes, Conservation, MODS). */
const KIND_RANK: Record<ActionKind, number> = { salesNote: 0, questionnaire: 0, conservation: 1, mod: 2, uwFollowUp: 3, eapp: 4, delivery: 5, icmCheck: 6 };

/** The agent says they did it on the carrier's side. That means waiting for the source, never cleared. */
export interface HandledNote {
  at: number; by: string; note: string; revision: number | null;
  /** The questionnaire requests this answer covered (see requestMark). A request that isn't here still needs the agent. */
  requests?: readonly string[];
}

/**
 * An open requirement. `clearedAt` needs its own evidence: a response we drafted, a ticked box or the item dropping off a
 * list is never clearance. `missingSince` records that it was not on the latest list we read.
 */
export interface ActionItem {
  id: string; kind: ActionKind; source: SourceId;
  openedAt: number; dueAt: number | null; seenAt: number;
  /** Short made-up description. Real note text never goes in code, tests or screenshots. */
  summary: string;
  next: string;
  clearedAt?: number | null;
  /** A response was prepared in Dispatch (preview only). Still the agent's to finish. */
  respondedAt?: number | null;
  /** The agent finished it outside Dispatch. A newer revision from the source makes this out of date. */
  handled?: HandledNote | null;
  missingSince?: number | null;
  /** The source's own version of this item, when it gives one. */
  revision?: number | null;
}

/** A questionnaire request read from an AWS sales note, normalized. `forms` are the names the note used. */
export interface QuestionnaireRequest {
  id: string; noteId: string; agentId: string; writerId: string; appNumber: string; insured: string;
  forms: string[]; wording: 'explicit' | 'unclear'; origin: 'carrier' | 'spotter'; at: number;
}

/**
 * One signed ICM row. `month` is the ICM report's own month, exactly as the report gives it. It is never worked out from
 * a date or from Dispatch's production month. `id` + `revision` identify the row, so reading it again changes nothing.
 */
export interface Credit {
  period: string; gross: number; net: number; seenAt: number;
  id?: string; revision?: number | null; month?: string; postedAt?: number | null;
}

/** Names one item. The number alone is not enough: an AWS note and a MOD can carry the same one. */
export type ItemRef = Pick<ActionItem, 'id' | 'source' | 'kind'>;
export const sameItem = (a: ItemRef, b: ItemRef) => a.id === b.id && a.source === b.source && a.kind === b.kind;
export const itemKey = (a: ItemRef) => `${a.source}|${a.kind}|${a.id}`;

/** A person has to look: two copies disagree, or something newer showed up after clearance. */
export interface Flag extends ItemRef { reason: SettleReason }
export const FLAG_TEXT: Record<SettleReason, string> = {
  conflictingRows: 'Two readings of this item disagree. The earlier date is shown until you check.',
  newerAfterClearance: 'A newer version showed up after this was cleared. Check if the carrier wants something new.',
};

export interface Deal {
  id: string; agentId: string; insured: string; contactId: string;
  /** Made-up application number. */
  appNumber: string; plan: string; alp: number; alpType: 'Standard' | 'Trial';
  /** Text, so leading zeros stay. Null or missing = not read yet, never guessed from the application number. */
  policyNumber?: string | null; writerId?: string | null; accountId?: string | null;
  evidence: Evidence[]; actions: ActionItem[]; requests: QuestionnaireRequest[]; credits: Credit[];
  flags?: Flag[];
}

const has = (d: Deal, s: StageId) => d.evidence.some(e => e.stage === s);
export const isOpen = (a: ActionItem) => !a.clearedAt;
/** Open, but the agent's part is done for the version now on file. */
export const isWaiting = (a: ActionItem) => isOpen(a) && !!a.handled && (a.handled.revision ?? 0) >= (a.revision ?? 0);

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** What one request asked for. If the source changes it, that is a new request. */
export const requestMark = (r: QuestionnaireRequest) => JSON.stringify([r.id, r.appNumber, r.writerId, tidy(r.insured), r.wording, r.forms.map(tidy).sort()]);
/** Every carrier request on one AWS note, repeats once. */
const noteRequests = (d: Deal, noteId: string) => d.requests.filter(r => r.noteId === noteId && r.origin === 'carrier' && r.agentId === d.agentId)
  .filter((r, i, all) => all.findIndex(x => requestMark(x) === requestMark(r)) === i);
/** Requests on this item that the recorded answer did not cover. They keep the note in the queue. */
export const leftToAnswer = (d: Deal, a: ActionItem): QuestionnaireRequest[] =>
  isWaiting(a) && a.source === 'aws' && a.handled!.requests ? noteRequests(d, a.id).filter(r => !a.handled!.requests!.includes(requestMark(r))) : [];
/** The agent's part is done, and nothing on the same note was left out of it. */
export const isDone = (d: Deal, a: ActionItem) => isWaiting(a) && !leftToAnswer(d, a).length;

// ---------- Settling: one answer whatever order the copies arrived in ----------

/** Merge repeated copies of the same item, so a stale copy can't bring a cleared item back. Safe to run twice. */
export function settle(d: Deal): Deal {
  const { rows } = settleRows(d.actions);
  // Settled per source and kind, so a flag names the exact item and never one that only shares its number.
  const review: Flag[] = rows.flatMap(({ id, source, kind }) => settleRows(d.actions.filter(a => sameItem(a, { id, source, kind }))).review.map(({ reason }) => ({ id, source, kind, reason })));
  const actions = rows.map(r => {
    const notes = d.actions.filter(a => sameItem(a, r) && a.handled).map(a => a.handled!);
    const last = notes.sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0) || b.at - a.at)[0];
    return last ? { ...r, handled: last } : r;
  });
  const flags = [...(d.flags ?? []), ...review].filter((f, i, all) => all.findIndex(x => sameItem(x, f) && x.reason === f.reason) === i);
  return { ...d, actions, ...(flags.length ? { flags } : {}) };
}

/** Only this agent's deals, settled. Anything that belongs to someone else is left out and counted, never mixed in. */
export function ownDeals(deals: Deal[], agentId: string) {
  const own = deals.filter(d => d.agentId === agentId);
  const strayRequests = own.reduce((n, d) => n + d.requests.filter(r => r.agentId !== agentId).length, 0);
  const mine = own.map(d => ({ ...settle(d), requests: d.requests.filter(r => r.agentId === agentId) }));
  return { deals: mine, rejected: deals.length - own.length + strayRequests };
}

// ---------- Credit ----------

export type CreditIssue = 'conflictingRow' | 'noRowId';
export const CREDIT_ISSUE_TEXT: Record<CreditIssue, string> = {
  conflictingRow: 'Two readings of the same ICM row disagree. The first one read is counted until you check.',
  noRowId: 'An ICM row came without its own number. Identical copies are counted once.',
};

/**
 * Each ICM row once. The highest revision of a row replaces earlier ones, and a repeat changes nothing. A reversal is its
 * own signed row with its own id. Rows without an id are matched on everything except when we saw them.
 */
export function settleCredits(rows: Credit[]): { rows: Credit[]; issues: CreditIssue[] } {
  const groups = new Map<string, Credit[]>();
  const content = (c: Credit) => JSON.stringify([c.month ?? c.period, c.gross, c.net, c.postedAt ?? null]);
  for (const c of rows) { const k = c.id ? `id:${c.id}` : `row:${content(c)}`; groups.set(k, [...(groups.get(k) ?? []), c]); }
  const issues = new Set<CreditIssue>();
  const out = [...groups.values()].map(g => {
    if (!g[0].id) issues.add('noRowId');
    const top = Math.max(...g.map(c => c.revision ?? 0));
    const same = g.filter(c => (c.revision ?? 0) === top).sort((a, b) => a.seenAt - b.seenAt || content(a).localeCompare(content(b)));
    if (new Set(same.map(content)).size > 1) issues.add('conflictingRow');
    return same[0];
  });
  return { rows: out.sort((a, b) => (a.postedAt ?? a.seenAt) - (b.postedAt ?? b.seenAt) || content(a).localeCompare(content(b))), issues: [...issues] };
}

const monthOf = (c: Credit) => c.month ?? c.period;
/** Posted credit adds up from ICM rows only, for one ICM month or for all of them. Open MODs and Conservation never change it. */
export const creditTotal = (d: Deal, month?: string) => settleCredits(d.credits).rows.filter(c => month == null || monthOf(c) === month)
  .reduce((t, c) => ({ gross: t.gross + c.gross, net: t.net + c.net }), { gross: 0, net: 0 });

/** The ICM months that have rows, newest first, each with its own total. Months are never added together silently. */
export function creditMonths(deals: Deal[]) {
  const by = new Map<string, { month: string; label: string; gross: number; net: number; policies: Set<string> }>();
  for (const d of deals) for (const c of settleCredits(d.credits).rows) {
    const m = by.get(monthOf(c)) ?? { month: monthOf(c), label: c.period, gross: 0, net: 0, policies: new Set<string>() };
    m.gross += c.gross; m.net += c.net; m.policies.add(d.id);
    by.set(monthOf(c), m);
  }
  return [...by.values()].sort((a, b) => b.month.localeCompare(a.month)).map(m => ({ ...m, policies: m.policies.size }));
}

export type CreditState = 'none' | 'unread' | 'credited' | 'reduced' | 'reversed' | 'owed';
/** What the credit is worth now, apart from the fact that it posted once. */
export function creditState(d: Deal): CreditState {
  const { rows } = settleCredits(d.credits);
  if (!rows.length) return has(d, 'posted') ? 'unread' : 'none';
  const net = rows.reduce((t, c) => t + c.net, 0), first = rows.find(c => c.net > 0)?.net ?? 0;
  if (net < 0) return 'owed';
  if (net === 0) return 'reversed';
  return rows.some(c => c.net < 0) && net < first ? 'reduced' : 'credited';
}

// ---------- Milestones and status ----------

/** The furthest milestone that has evidence, or null when there is none at all. Earlier gaps stay "unknown". */
export function lastVerified(d: Deal): { stage: StageId; label: string; at: number; source: SourceId } | null {
  for (const s of [...STAGES].reverse()) {
    const e = d.evidence.filter(x => x.stage === s.id).sort((a, b) => b.at - a.at)[0];
    if (e) return { stage: s.id, label: s.label, at: e.at, source: e.source };
  }
  return null;
}

/** Each milestone on its own: date + source when we have it, otherwise unknown. */
export function milestones(d: Deal) {
  return STAGES.map(s => {
    const e = d.evidence.filter(x => x.stage === s.id).sort((a, b) => b.at - a.at)[0];
    return { ...s, at: e?.at ?? null, seenAt: e?.seenAt ?? null, from: e?.source ?? null };
  });
}

/** When this deal was last looked at in any source, or null when it never was. */
export const lastChecked = (d: Deal): number | null =>
  Math.max(0, ...d.evidence.map(e => e.seenAt), ...d.actions.map(a => a.seenAt), ...d.credits.map(c => c.seenAt)) || null;

/** Did the last good ICM check really read the days after this approval? A check from before it proves nothing. */
export function icmCovers(d: Deal, sources: SourceCheck[]): boolean {
  const approved = d.evidence.filter(e => e.stage === 'sgaApproved').sort((a, b) => b.at - a.at)[0];
  const icm = sources.find(s => s.source === 'icm');
  if (!approved || icm?.state !== 'ok' || icm.checkedAt == null) return false;
  const span = icm.covers ?? null;
  return !!span && span.from <= approved.at && Math.min(span.to, icm.checkedAt) > approved.at;
}

const OPEN_WORDS: [string, (k: ActionKind) => boolean][] = [
  ['MOD', k => k === 'mod'], ['Conservation', k => k === 'conservation'], ['AWS note', k => k === 'salesNote' || k === 'questionnaire'],
];

/** The plain status line. Credit and open work are reported side by side, never netted against each other. */
export function statusLine(deal: Deal, sources: SourceCheck[]): string {
  const d = settle(deal), kinds = d.actions.filter(isOpen).map(a => a.kind);
  const note = kinds.some(k => k === 'salesNote' || k === 'questionnaire');
  const words = OPEN_WORDS.filter(([, is]) => kinds.some(is)).map(([w]) => w);
  const credit = creditState(d);
  const open = (base: string, list = words) => (list.length ? `${base} \u00b7 ${list.join(' and ')} open` : base);
  if (credit !== 'none') return open({ credited: words.length ? 'Netted' : 'Posted', unread: words.length ? 'Posted' : 'Posted \u00b7 amount not read',
    reduced: 'Credit reduced', reversed: 'Credit reversed', owed: 'Credit below zero' }[credit]);
  const base = has(d, 'icmUploaded') ? 'Uploaded \u00b7 posting unverified'
    : has(d, 'sgaApproved') ? (icmCovers(d, sources) ? 'SGA approved \u00b7 awaiting ICM' : 'SGA approved \u00b7 posting unverified') : null;
  if (base) return open(base);
  const rest = words.filter(w => w !== 'AWS note');
  if (note) return rest.length ? `${words.slice().reverse().join(' and ')} open` : 'AWS sales note open';
  if (has(d, 'awsCleared')) return open('Notes cleared \u00b7 awaiting SGA', rest);
  if (has(d, 'submitted')) return open('Submitted \u00b7 in underwriting', rest);
  if (has(d, 'written')) return open('Written \u00b7 submission unverified', rest);
  return open('Status unknown \u00b7 nothing read yet', rest);
}

// ---------- Dates ----------

const ET = 'America/New_York';
const dayNumber = (ms: number, tz: string) => { const p = parts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d) / 86_400_000; };
/** Whole calendar days from one day to another in the agent's zone. A 23 or 25 hour day still counts as one. */
export const daysApart = (from: number, to: number, tz = ET) => Math.round(dayNumber(to, tz) - dayNumber(from, tz));
/** "Complete By" is a day with no time. Noon in the agent's zone keeps it on that day all year. */
export function dueFromDay(day: string | null, tz = ET): number | null {
  const m = day?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? zoned(+m[1], +m[2], +m[3], 12, 0, tz) : null;
}

export type Urgency = 'overdue' | 'today' | 'soon' | 'later' | 'none';
export function urgency(due: number | null, startOfToday: number, tz = ET): Urgency {
  if (due == null) return 'none';
  const n = daysApart(startOfToday, due, tz);
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n < 3 ? 'soon' : 'later';
}

// ---------- The queue ----------

export interface QueueItem { deal: Deal; action: ActionItem; urgency: Urgency; flags: Flag[] }
const URGENCY_RANK: Record<Urgency, number> = { overdue: 0, today: 1, soon: 2, later: 3, none: 4 };
export const byUrgency = (a: QueueItem, b: QueueItem) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]
  || (a.action.dueAt ?? Infinity) - (b.action.dueAt ?? Infinity)
  || KIND_RANK[a.action.kind] - KIND_RANK[b.action.kind]
  || a.deal.id.localeCompare(b.deal.id) || a.action.id.localeCompare(b.action.id);

/** Approved with no posting seen. Listed next to any open MOD, because one never answers the other. */
function icmCheck(d: Deal, sources: SourceCheck[]): ActionItem | null {
  if (!has(d, 'sgaApproved') || has(d, 'posted') || d.credits.length) return null;
  const icm = sources.find(s => s.source === 'icm'), covered = icmCovers(d, sources);
  return { id: `${d.id}-icm`, kind: 'icmCheck', source: 'icm', openedAt: milestones(d).find(m => m.id === 'sgaApproved')!.at!, dueAt: null, seenAt: icm?.checkedAt ?? 0,
    summary: covered ? 'Approved, and ICM was read after that with no posting yet' : 'Approved, but ICM has not been read since', next: 'Check ICM Weekly Submit' };
}

/** Every open item on one deal, split by whose turn it is. */
export function dealItems(deal: Deal, sources: SourceCheck[], startOfToday: number, tz = ET): { todo: QueueItem[]; waiting: QueueItem[] } {
  const d = settle(deal);
  const item = (action: ActionItem): QueueItem => ({ deal: d, action, urgency: urgency(action.dueAt, startOfToday, tz), flags: (d.flags ?? []).filter(f => sameItem(f, action)) });
  const open = d.actions.filter(isOpen), check = icmCheck(d, sources);
  return {
    todo: [...open.filter(a => !isDone(d, a)), ...(check ? [check] : [])].map(item).sort(byUrgency),
    waiting: open.filter(a => isDone(d, a)).map(item).sort(byUrgency),
  };
}

/** What the agent has to do, most urgent first: overdue, then by due date, then by kind. No due date goes last. */
export function queue(deals: Deal[], sources: SourceCheck[], startOfToday: number, tz = ET): QueueItem[] {
  return deals.flatMap(d => dealItems(d, sources, startOfToday, tz).todo).sort(byUrgency);
}
/** The agent's part is done and the source has not confirmed. Not counted as an action. */
export function waitingList(deals: Deal[], sources: SourceCheck[], startOfToday: number, tz = ET): QueueItem[] {
  return deals.flatMap(d => dealItems(d, sources, startOfToday, tz).waiting).sort(byUrgency);
}
/** PROPOSED. A waiting item still warns when its deadline is this close or already past. */
export const dueWarning = (i: QueueItem) => i.urgency === 'overdue' || i.urgency === 'today' || i.urgency === 'soon';

/** The next action for one deal (first in its queue), or null when nothing needs the agent. */
export function nextAction(d: Deal, sources: SourceCheck[], startOfToday: number, tz = ET): QueueItem | null {
  return dealItems(d, sources, startOfToday, tz).todo[0] ?? null;
}

/** Action count and unique policies are reported separately (one policy can carry several items). */
export function counts(items: QueueItem[]) {
  return { actions: items.length, policies: new Set(items.map(i => i.deal.id)).size };
}

// ---------- Questionnaire requests ----------

/**
 * The exact form names a note may use, for the forms Dispatch can fill (ids and titles match src/forms/questionnaires.ts, and
 * a test keeps them in step). Only a full name counts. A word inside a longer phrase ("joint application") never does.
 */
export const FORMS: { id: string; title: string; names: string[] }[] = [
  { id: 'alcohol', title: 'Alcohol use', names: ['alcohol'] },
  { id: 'arrest', title: 'Arrest', names: ['arrest record'] },
  { id: 'back', title: 'Back / joint', names: ['back', 'back and joint', 'back or joint', 'back disorder'] },
  { id: 'bp', title: 'High blood pressure', names: ['blood pressure', 'hypertension'] },
  { id: 'cancer', title: 'Cancer / tumor', names: ['cancer', 'tumor', 'cancer and tumor', 'cancer or tumor'] },
  { id: 'child', title: 'Child coverage', names: [] },
  { id: 'depression', title: 'Depression', names: [] },
  { id: 'diabetic', title: 'Diabetic', names: ['diabetes'] },
  { id: 'digestive', title: 'Digestive tract', names: ['digestive'] },
  { id: 'drug', title: 'Drug', names: ['drug use'] },
  { id: 'habits', title: 'Habits addendum', names: ['habits'] },
  { id: 'murmur', title: 'Heart murmur', names: ['murmur'] },
  { id: 'heart', title: 'Heart / circulatory', names: ['heart', 'heart and circulatory', 'heart or circulatory'] },
  { id: 'kidney', title: 'Kidney', names: [] },
  { id: 'medical', title: 'Medical info sheet', names: ['medical information sheet'] },
  { id: 'respiratory', title: 'Respiratory', names: [] },
  { id: 'seizure', title: 'Seizure', names: ['seizures'] },
];
const formName = (s: string) => tidy(s).replace(/\s*\/\s*/g, '/').replace(/\s+(questionnaire|form)$/, '');
export const formFor = (name: string): string | null => FORMS.find(f => [f.title, ...f.names].some(n => formName(n) === formName(name)))?.id ?? null;
export const formTitle = (id: string) => FORMS.find(f => f.id === id)?.title ?? id;

export type HoldReason = 'otherAgent' | 'wrongDeal' | 'wrongWriter' | 'identity' | 'noteClosed' | 'noteConflict' | 'unclear' | 'unsupported' | 'duplicate';
export type Review = { ok: true; forms: string[]; deal: Deal; note: ActionItem } | { ok: false; reason: HoldReason; detail: string };

const held = (reason: HoldReason, detail: string): Review => ({ ok: false, reason, detail });

/**
 * Decide whether "Review questionnaire" can be offered for one request on ONE deal: the deal the request sits under.
 * The agent, writer, application, insured and the exact open AWS note must all match that deal. A match with some other
 * deal is a reason to hold it, never a reason to offer it. Everything unclear is held for a person.
 */
export function reviewRequest(req: QuestionnaireRequest, parent: Deal, agentId: string, taken: Set<string>): Review {
  if (req.agentId !== agentId || parent.agentId !== agentId) return held('otherAgent', 'Belongs to another agent. Left out.');
  if (req.origin !== 'carrier') return held('unclear', 'Spotter suggestion, not a carrier request.');
  const deal = settle(parent);
  if (!req.appNumber || req.appNumber !== deal.appNumber) return held('wrongDeal', 'The application number on the note is not this one.');
  if (!req.writerId || req.writerId !== deal.writerId) return held('wrongWriter', 'The writing agent on the note is missing or different.');
  if (!req.insured || tidy(req.insured) !== tidy(deal.insured)) return held('identity', 'The insured on the note does not match this application.');
  const notes = deal.actions.filter(a => a.id === req.noteId && a.source === 'aws' && (a.kind === 'questionnaire' || a.kind === 'salesNote'));
  if (notes.length !== 1) return held('noteClosed', 'The AWS note this came from is not on this application.');
  if (!isOpen(notes[0])) return held('noteClosed', 'AWS already cleared the note this came from.');
  if (isWaiting(notes[0]) && !leftToAnswer(deal, notes[0]).some(r => requestMark(r) === requestMark(req))) return held('noteClosed', 'You already handled this note. Waiting for AWS to confirm.');
  if (deal.flags?.some(f => sameItem(f, notes[0]))) return held('noteConflict', FLAG_TEXT.conflictingRows);
  if (req.wording !== 'explicit') return held('unclear', 'The note does not clearly ask for a questionnaire.');
  const unknown = req.forms.filter(w => !formFor(w));
  if (!req.forms.length || unknown.length) return held('unsupported', unknown.length ? `No exact form in Dispatch for: ${unknown.join(', ')}.` : 'The note does not name a form.');
  const forms = [...new Set(req.forms.map(w => formFor(w)!))];
  if (forms.some(f => taken.has(`${req.appNumber}:${f}`))) return held('duplicate', 'This form was already requested on another note for this application.');
  return { ok: true, forms, deal, note: notes[0] };
}

export const requestKey = (dealId: string, requestId: string) => `${dealId}|${requestId}`;

/**
 * Review every request on the agent's deals in date order. The first explicit request for a form is offered; a later one
 * for the same application and form is held as a duplicate. Each request stays tied to its own note, so clearing one
 * note never closes another. The same request read twice counts once, and two versions of one request are both held.
 */
export function reviewAll(deals: Deal[], agentId: string) {
  const taken = new Set<string>(), out = new Map<string, Review>();
  const all = deals.flatMap(deal => deal.requests.map(r => ({ deal, r }))).sort((a, b) => a.r.at - b.r.at || a.r.id.localeCompare(b.r.id));
  for (const { deal, r } of all) {
    const key = requestKey(deal.id, r.id);
    if (out.has(key)) continue;
    if (new Set(deal.requests.filter(x => x.id === r.id).map(x => JSON.stringify(x))).size > 1) { out.set(key, held('noteConflict', 'Two readings of this request disagree.')); continue; }
    const v = reviewRequest(r, deal, agentId, taken);
    // A form asked for on a note that is already finished still counts, so asking again is looked at by a person.
    const asked = v.ok ? v.forms : v.reason === 'noteClosed' && r.wording === 'explicit' ? r.forms.map(formFor) : [];
    for (const f of asked) if (f) taken.add(`${r.appNumber}:${f}`);
    out.set(key, v);
  }
  return out;
}

/** What the agent confirmed, frozen. The checklist shows only this, and it is checked again before anything is recorded. */
export interface QuestionnaireTicket {
  readonly dealId: string; readonly noteId: string; readonly noteRevision: number | null; readonly requestIds: readonly string[]; readonly forms: readonly string[];
  /** Exactly what was confirmed, and the other requests on the note that this does not answer. */
  readonly requests: readonly string[]; readonly leftOut: readonly string[];
  readonly agentId: string; readonly writerId: string; readonly appNumber: string; readonly policyNumber: string | null; readonly insured: string;
}
export function openTicket(deals: Deal[], dealId: string, noteId: string, agentId: string): QuestionnaireTicket | null {
  const deal = deals.find(d => d.id === dealId), reviews = reviewAll(deals, agentId);
  if (!deal) return null;
  const good = deal.requests.filter(r => r.noteId === noteId).flatMap(r => { const v = reviews.get(requestKey(dealId, r.id)); return v?.ok ? [{ r, v }] : []; });
  if (!good.length) return null;
  const requests = [...new Set(good.map(x => requestMark(x.r)))].sort(), before = good[0].v.note.handled, answered = isWaiting(good[0].v.note) ? before?.requests ?? [] : [];
  const leftOut = noteRequests(deal, noteId).map(requestMark).filter(m => !requests.includes(m) && !answered.includes(m)).sort();
  return Object.freeze({ dealId, noteId, noteRevision: good[0].v.note.revision ?? null, requestIds: Object.freeze([...new Set(good.map(x => x.r.id))]), requests: Object.freeze(requests), leftOut: Object.freeze(leftOut),
    forms: Object.freeze([...new Set(good.flatMap(x => x.v.forms))]), agentId, writerId: deal.writerId!, appNumber: deal.appNumber, policyNumber: deal.policyNumber ?? null, insured: deal.insured });
}
/** Still exactly what was confirmed? Anything different (client, writer, note, forms, assignment, another request on the note) means start again. */
export const ticketStillGood = (t: QuestionnaireTicket, deals: Deal[], agentId: string) => JSON.stringify(openTicket(deals, t.dealId, t.noteId, agentId)) === JSON.stringify(t);

// ---------- Changes ----------

/** One item, named in full. A bare number is only taken when nothing else on the deal shares it. */
type Which = string | ItemRef;
const find = (d: Deal, which: Which): ItemRef | null => {
  if (typeof which !== 'string') return which;
  const fits = d.actions.filter(a => a.id === which);
  return fits.length && fits.every(a => sameItem(a, fits[0])) ? fits[0] : null;
};
const onItem = (d: Deal, which: Which, f: (a: ActionItem) => ActionItem): Deal => {
  const ref = find(d, which);
  return ref ? { ...d, actions: d.actions.map(a => (sameItem(a, ref) ? f(a) : a)) } : d;
};

/** Close one item only when its own clearance is recorded. Returns a new deal. */
export const clearAction = (d: Deal, which: Which, at: number): Deal => onItem(d, which, a => ({ ...a, clearedAt: at }));

/** Record that a response was prepared (preview). It is still the agent's to finish. */
export const markResponded = (d: Deal, which: Which, at: number): Deal => onItem(d, which, a => ({ ...a, respondedAt: at }));

/**
 * The agent did it outside Dispatch. The item leaves the action count and waits for the source to confirm, unless the note
 * holds another request this did not answer. `requests` names what was answered. Without it, only the ones Dispatch could offer count.
 */
export const markHandled = (d: Deal, which: Which, h: Omit<HandledNote, 'revision'>): Deal => {
  const ref = find(d, which), s = settle(d), now = ref && s.actions.find(a => sameItem(a, ref));
  if (!now) return d;
  const revision = now.revision ?? null, earlier = isWaiting(now) ? now.handled!.requests ?? [] : [], reviews = reviewAll([s], d.agentId);
  const requests = now.source !== 'aws' ? undefined : [...new Set([...earlier, ...(h.requests ?? noteRequests(s, now.id).filter(r => reviews.get(requestKey(d.id, r.id))?.ok).map(requestMark))])];
  return onItem(d, now, a => ({ ...a, handled: { ...h, revision, ...(requests ? { requests } : {}) } }));
};
/** Take that back (tapped by mistake). */
export const unmarkHandled = (d: Deal, which: Which): Deal => onItem(d, which, a => ({ ...a, handled: null }));
/** Every carrier request on a note, for an answer the agent gave about the whole note. */
export const allRequests = (d: Deal, a: ItemRef): string[] => (a.source === 'aws' ? noteRequests(d, a.id).map(requestMark) : []);

// ---------- History ----------

export interface HistoryRow { at: number; seenAt: number; source: SourceId; text: string }
const signed = (v: number) => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US')}`;

/** Everything that happened on one deal, oldest first, for the case view. Repeated copies show once. */
export function history(deal: Deal): HistoryRow[] {
  const d = settle(deal), rows: HistoryRow[] = [];
  for (const e of d.evidence) rows.push({ at: e.at, seenAt: e.seenAt, source: e.source, text: STAGES.find(s => s.id === e.stage)!.label });
  for (const a of d.actions) {
    const name = ACTION_LABEL[a.kind];
    rows.push({ at: a.openedAt, seenAt: a.seenAt, source: a.source, text: `${name} opened \u00b7 ${a.summary}` });
    if (a.respondedAt) rows.push({ at: a.respondedAt, seenAt: a.respondedAt, source: 'dispatch', text: `${name} \u00b7 response prepared in Dispatch (not clearance)` });
    if (a.handled) rows.push({ at: a.handled.at, seenAt: a.handled.at, source: 'dispatch', text: `${name} \u00b7 you handled it: ${a.handled.note} (not clearance)` });
    if (a.missingSince) rows.push({ at: a.missingSince, seenAt: a.missingSince, source: a.source, text: `${name} not on the latest list \u00b7 clearance unconfirmed` });
    if (a.clearedAt) rows.push({ at: a.clearedAt, seenAt: a.clearedAt, source: a.source, text: `${name} cleared` });
  }
  for (const c of settleCredits(d.credits).rows) rows.push({ at: c.postedAt ?? c.seenAt, seenAt: c.seenAt, source: 'icm',
    text: `${c.period} \u00b7 gross ${signed(c.gross)} \u00b7 net ${signed(c.net)}${c.net < 0 ? ' \u00b7 reversal' : ''}${(c.revision ?? 1) > 1 ? ` \u00b7 corrected (version ${c.revision})` : ''}` });
  return rows.sort((a, b) => a.at - b.at || a.text.localeCompare(b.text));
}
