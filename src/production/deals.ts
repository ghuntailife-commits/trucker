// Production deal tracking (T-030, private preview, 2026-12-24). One deal = one insured's policy from a Dispatch sale.
// Each milestone needs its own evidence from its own source, and missing evidence is "unknown", never assumed.
// Rules come from POLICY_LIFECYCLE.md and PRODUCTION_ACCESS_STUDY.md on docs/dispatch-shared-context:
//   Written → Submitted → AWS sales notes cleared → SGA approved → ICM upload → posted credit.
//   MODS and Conservation can open after credit and never change credit by themselves.
//   A questionnaire request usually comes from an AWS sales note, but a sales note is not always a questionnaire.
// Everything here is plain data in, plain data out, so a real source can replace the fictional one later.

export type SourceId = 'dispatch' | 'aws' | 'icm' | 'mods';
export const SOURCE_LABEL: Record<SourceId, string> = { dispatch: 'Dispatch', aws: 'AWS', icm: 'ICM', mods: 'MODS' };

/** How current one source is for this agent. 'login' = the last check hit a sign-in screen. */
export interface SourceCheck { source: SourceId; checkedAt: number | null; state: 'ok' | 'login' | 'never' }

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

/**
 * An open requirement. `cleared` needs its own evidence (`clearedAt` + source): a response we drafted, a ticked box or the
 * item dropping off a list is never clearance. `missingSince` records that it was not on the latest list we read.
 */
export interface ActionItem {
  id: string; kind: ActionKind; source: SourceId;
  openedAt: number; dueAt: number | null; seenAt: number;
  /** Short made-up description. Real note text never goes in code, tests or screenshots. */
  summary: string;
  next: string;
  clearedAt?: number | null;
  /** A response was prepared in Dispatch (preview only). Not clearance. */
  respondedAt?: number | null;
  missingSince?: number | null;
}

/** A questionnaire request read from an AWS sales note, normalized. `forms` are the words the note used. */
export interface QuestionnaireRequest {
  id: string; noteId: string; agentId: string; appNumber: string; insured: string;
  forms: string[]; wording: 'explicit' | 'unclear'; origin: 'carrier' | 'spotter'; at: number;
}

export interface Credit { period: string; gross: number; net: number; seenAt: number }

export interface Deal {
  id: string; agentId: string; insured: string; contactId: string;
  /** Made-up application number. */
  appNumber: string; plan: string; alp: number; alpType: 'Standard' | 'Trial';
  evidence: Evidence[]; actions: ActionItem[]; requests: QuestionnaireRequest[]; credits: Credit[];
}

const DAY = 86_400_000;
const has = (d: Deal, s: StageId) => d.evidence.some(e => e.stage === s);
export const isOpen = (a: ActionItem) => !a.clearedAt;

/** Only this agent's deals. Anything that belongs to someone else is left out and counted, never mixed in. */
export function ownDeals(deals: Deal[], agentId: string) {
  const own = deals.filter(d => d.agentId === agentId);
  const strayRequests = own.reduce((n, d) => n + d.requests.filter(r => r.agentId !== agentId).length, 0);
  const mine = own.map(d => ({ ...d, requests: d.requests.filter(r => r.agentId === agentId) }));
  return { deals: mine, rejected: deals.length - own.length + strayRequests };
}

/** The furthest milestone that has evidence. Earlier ones without evidence stay "unknown", they are not filled in. */
export function lastVerified(d: Deal): { stage: StageId; label: string; at: number; source: SourceId } {
  let best = STAGES[0], at = 0, source: SourceId = 'dispatch';
  for (const s of STAGES) {
    const e = d.evidence.filter(x => x.stage === s.id).sort((a, b) => b.at - a.at)[0];
    if (e) { best = s; at = e.at; source = e.source; }
  }
  return { stage: best.id, label: best.label, at, source };
}

/** Each milestone on its own: date + source when we have it, otherwise unknown. */
export function milestones(d: Deal) {
  return STAGES.map(s => {
    const e = d.evidence.filter(x => x.stage === s.id).sort((a, b) => b.at - a.at)[0];
    return { ...s, at: e?.at ?? null, seenAt: e?.seenAt ?? null, from: e?.source ?? null };
  });
}

/** When this deal was last looked at in any source. */
export const lastChecked = (d: Deal) => Math.max(0, ...d.evidence.map(e => e.seenAt), ...d.actions.map(a => a.seenAt), ...d.credits.map(c => c.seenAt));

/** The plain status line. Credit and open work are reported side by side, never netted against each other. */
export function statusLine(d: Deal, sources: SourceCheck[]): string {
  const open = d.actions.filter(isOpen);
  const mod = open.some(a => a.kind === 'mod'), cons = open.some(a => a.kind === 'conservation');
  const note = open.some(a => a.kind === 'salesNote' || a.kind === 'questionnaire');
  const icm = sources.find(s => s.source === 'icm');
  if (has(d, 'posted')) return mod ? 'Netted · MOD open' : cons ? 'Netted · Conservation open' : 'Posted';
  if (has(d, 'icmUploaded')) return 'Uploaded · posting unverified';
  if (has(d, 'sgaApproved')) return icm?.state === 'ok' ? 'SGA approved · awaiting ICM' : 'SGA approved · posting unverified';
  if (has(d, 'awsCleared')) return 'Notes cleared · awaiting SGA';
  if (note) return 'AWS sales note open';
  if (has(d, 'submitted')) return 'Submitted · in underwriting';
  return 'Written · submission unverified';
}

export type Urgency = 'overdue' | 'today' | 'soon' | 'later' | 'none';
export function urgency(due: number | null, startOfToday: number): Urgency {
  // Complete By dates are whole days: anything due before today is overdue, anything due today is "today".
  if (due == null) return 'none';
  if (due < startOfToday) return 'overdue';
  if (due < startOfToday + DAY) return 'today';
  if (due < startOfToday + 3 * DAY) return 'soon';
  return 'later';
}

export interface QueueItem { deal: Deal; action: ActionItem; urgency: Urgency }

/**
 * The action queue: every open item on every deal, most urgent first. Overdue, then by due date, then by kind
 * (sales notes, Conservation, MODS, ...). Items with no due date go last.
 * When a deal has no open item but the next step is a check (approved, no ICM posting seen), that check is listed too.
 */
export function queue(deals: Deal[], sources: SourceCheck[], startOfToday: number): QueueItem[] {
  const out: QueueItem[] = [];
  for (const deal of deals) {
    for (const a of deal.actions.filter(isOpen)) out.push({ deal, action: a, urgency: urgency(a.dueAt, startOfToday) });
    if (!deal.actions.some(isOpen) && has(deal, 'sgaApproved') && !has(deal, 'posted')) {
      const icm = sources.find(s => s.source === 'icm');
      out.push({ deal, urgency: 'none', action: { id: `${deal.id}-icm`, kind: 'icmCheck', source: 'icm', openedAt: lastVerified(deal).at, dueAt: null,
        seenAt: icm?.checkedAt ?? 0, summary: 'Approved, no ICM posting seen yet', next: 'Check ICM Weekly Submit' } });
    }
  }
  const order: Record<Urgency, number> = { overdue: 0, today: 1, soon: 2, later: 3, none: 4 };
  return out.sort((a, b) => order[a.urgency] - order[b.urgency]
    || (a.action.dueAt ?? Infinity) - (b.action.dueAt ?? Infinity)
    || KIND_RANK[a.action.kind] - KIND_RANK[b.action.kind]);
}

/** The next action for one deal (first in its queue), or null when nothing is open. */
export function nextAction(d: Deal, sources: SourceCheck[], startOfToday: number): QueueItem | null {
  return queue([d], sources, startOfToday)[0] ?? null;
}

/** Action count and unique policies are reported separately (one policy can carry several items). */
export function counts(items: QueueItem[]) {
  return { actions: items.length, policies: new Set(items.map(i => i.deal.id)).size };
}

// ---------- Questionnaire requests ----------

/** Words a sales note may use, mapped to the questionnaire forms Dispatch already fills (src/forms/questionnaires.ts). */
const FORM_WORDS: [RegExp, string][] = [
  [/alcohol/i, 'alcohol'], [/arrest|criminal/i, 'arrest'], [/back|joint/i, 'back'], [/blood pressure|hypertension|\bbp\b/i, 'bp'],
  [/cancer|tumou?r/i, 'cancer'], [/child/i, 'child'], [/depress|anxiety|mental/i, 'depression'], [/diabet/i, 'diabetic'],
  [/digest|stomach|crohn|colitis/i, 'digestive'], [/drug/i, 'drug'], [/habit|tobacco|smok/i, 'habits'], [/murmur/i, 'murmur'],
  [/heart|circulat|cardi/i, 'heart'], [/kidney|renal/i, 'kidney'], [/medical info|medical information/i, 'medical'],
  [/respirat|asthma|copd|lung/i, 'respiratory'], [/seizure|epilep/i, 'seizure'],
];
export function formFor(word: string): string | null { return FORM_WORDS.find(([re]) => re.test(word))?.[1] ?? null; }

export type Review =
  | { ok: true; forms: string[]; deal: Deal }
  | { ok: false; reason: 'otherAgent' | 'noMatch' | 'identity' | 'unclear' | 'unsupported' | 'duplicate'; detail: string };

/**
 * Decide whether "Review questionnaire" can be offered for one request.
 * Offered only for an explicit carrier request whose application number, agent and insured all match one deal, whose forms
 * Dispatch supports, and that isn't already being handled. Everything else is held for a person to look at.
 */
export function reviewRequest(req: QuestionnaireRequest, deals: Deal[], agentId: string, handled: Set<string>): Review {
  if (req.agentId !== agentId) return { ok: false, reason: 'otherAgent', detail: 'Belongs to another agent. Left out.' };
  const byApp = deals.filter(d => d.agentId === agentId && d.appNumber === req.appNumber);
  if (byApp.length !== 1) return { ok: false, reason: 'noMatch', detail: byApp.length ? 'More than one deal has this application number.' : 'No deal has this application number.' };
  const deal = byApp[0];
  if (norm(deal.insured) !== norm(req.insured)) return { ok: false, reason: 'identity', detail: 'The insured on the note does not match the application.' };
  if (req.origin !== 'carrier') return { ok: false, reason: 'unclear', detail: 'Spotter suggestion, not a carrier request.' };
  if (req.wording !== 'explicit') return { ok: false, reason: 'unclear', detail: 'The note does not clearly ask for a questionnaire.' };
  const forms = req.forms.map(formFor);
  if (!forms.length || forms.some(f => !f)) return { ok: false, reason: 'unsupported', detail: `Dispatch has no form for: ${req.forms.filter(w => !formFor(w)).join(', ') || 'none named'}.` };
  const ids = [...new Set(forms as string[])];
  const dup = ids.filter(f => handled.has(`${req.appNumber}:${f}`));
  if (dup.length) return { ok: false, reason: 'duplicate', detail: 'This form was already requested on another note for this application.' };
  return { ok: true, forms: ids, deal };
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Review every request on the agent's deals in date order. The first explicit request for a form is offered; a later one
 * for the same application and form is held as a duplicate. Each request stays tied to its own note, so clearing one
 * note never closes another.
 */
export function reviewAll(deals: Deal[], agentId: string) {
  const handled = new Set<string>();
  const all = deals.flatMap(d => d.requests).sort((a, b) => a.at - b.at);
  return new Map(all.map(r => {
    const v = reviewRequest(r, deals, agentId, handled);
    if (v.ok) for (const f of v.forms) handled.add(`${r.appNumber}:${f}`);
    return [r.id, v] as const;
  }));
}

/** Close one item only when its own clearance is recorded. Returns a new deal. */
export function clearAction(d: Deal, actionId: string, at: number): Deal {
  return { ...d, actions: d.actions.map(a => (a.id === actionId ? { ...a, clearedAt: at } : a)) };
}

/** Record that a response was prepared (preview). The item stays open until a source confirms clearance. */
export function markResponded(d: Deal, actionId: string, at: number): Deal {
  return { ...d, actions: d.actions.map(a => (a.id === actionId ? { ...a, respondedAt: at } : a)) };
}

/** Posted credit adds up from ICM rows only. An open MOD or Conservation item never changes it. */
export const creditTotal = (d: Deal) => d.credits.reduce((t, c) => ({ gross: t.gross + c.gross, net: t.net + c.net }), { gross: 0, net: 0 });

/** Everything that happened on one deal, oldest first, for the drawer. */
export function history(d: Deal) {
  const rows: { at: number; seenAt: number; source: SourceId; text: string }[] = [];
  for (const e of d.evidence) rows.push({ at: e.at, seenAt: e.seenAt, source: e.source, text: STAGES.find(s => s.id === e.stage)!.label });
  for (const a of d.actions) {
    rows.push({ at: a.openedAt, seenAt: a.seenAt, source: a.source, text: `${ACTION_LABEL[a.kind]} opened · ${a.summary}` });
    if (a.respondedAt) rows.push({ at: a.respondedAt, seenAt: a.respondedAt, source: 'dispatch', text: `${ACTION_LABEL[a.kind]} · response prepared in Dispatch (not clearance)` });
    if (a.missingSince) rows.push({ at: a.missingSince, seenAt: a.missingSince, source: a.source, text: `${ACTION_LABEL[a.kind]} not on the latest list · clearance unconfirmed` });
    if (a.clearedAt) rows.push({ at: a.clearedAt, seenAt: a.clearedAt, source: a.source, text: `${ACTION_LABEL[a.kind]} cleared` });
  }
  for (const c of d.credits) rows.push({ at: c.seenAt, seenAt: c.seenAt, source: 'icm', text: `${c.period} · gross ${c.gross < 0 ? '-' : ''}$${Math.abs(c.gross).toLocaleString('en-US')} · net ${c.net < 0 ? '-' : ''}$${Math.abs(c.net).toLocaleString('en-US')}` });
  return rows.sort((a, b) => a.at - b.at);
}
