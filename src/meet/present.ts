// Presentation coaching from Google Meet (George, 2026-11-27): Gracie's Meet recordings put a transcript (and Gemini's
// notes) on the calendar event. Dispatch reads them, matches the event to the contact, and Claude writes what happened:
// the outcome, objections and how they were answered, the close, why it did or didn't close, and what to try next.
// Results are saved with the Quo call notes (quo_events, type "meet.presentation") so the contact's notes, Coaching,
// Ask the coach and the Team Playbook all pick them up. Pure, tested in test/present.test.ts.

import { OBJECTIONS } from '../quo/coach';
import { PLAYBOOK_FIELDS, readExchanges, type Exchange } from '../quo/playbook';
import { FACT_FIELDS, readFacts, type Topic } from '../brief/profile';

export const PRES_TYPE = 'meet.presentation';
export const PRES_OUTCOMES = ['Sold', 'Follow-up set', 'No sale', 'Unclear'] as const;
export type PresOutcome = typeof PRES_OUTCOMES[number];

/** The parts of the Hardcard & Catch-Up presentation, in order (George's deck, 2026-12-02). */
export const PRES_STAGES = ['Opening', 'Grab your letter', 'Letter recap', 'About Globe Life', 'No-cost benefits', 'Catch-up program',
  'Freedom of Choice certificate', 'Whole life vs term', 'Qualifying information', 'Benefit plans', 'Health questions', 'DocuSign'] as const;
export type PresStage = typeof PRES_STAGES[number];
export const PLANS = ['Gold', 'Silver', 'Bronze', 'Other', 'None'] as const;
export interface StageScore { stage: PresStage; covered: boolean; score: number; note: string }   // score 1-5, 0 = not covered

export interface PresTags {
  kind: 'presentation';
  /** The scorecard (v2, George 2026-12-02); presentations read before it have none until read again. */
  v?: 2;
  stages?: StageScore[];
  score?: number;                  // 1-10 overall
  minutes?: number;                // how long the presentation ran
  talkShare?: number;              // % of the talking done by the agent
  planOffered?: typeof PLANS[number]; planChosen?: typeof PLANS[number];
  monthly?: number;                // monthly premium quoted or sold
  spouse?: boolean;                // spouse or partner on the presentation
  referralsAsked?: boolean; referrals?: number;
  signals?: string[];              // buying signals heard
  strengths?: string[]; improve?: string[];
  presOutcome: PresOutcome;
  outcome: string;                 // for the Playbook and call sums: "Sold", "Callback set" or "Presented"
  objections: string[];
  whyNot: string[];                // the reasons it didn't close (empty when sold)
  closeAsked: boolean; closeHow: string;
  products: string[];
  wentWell: string; tryNext: string;
  exchanges: Exchange[];
  facts: { topic: Topic; fact: string }[];
  /** The client's name as said on the call (George, 2026-12-05: match presentations by name, not by the time slot). */
  clientName?: string;
}

export const PRES_PROMPT = `You coach a Globe Life insurance agent. You get the transcript (or Google Meet's notes) of one video presentation the agent gave a union or transport worker (UPS, USPS, rail, trucking): the agent explains the no-cost union benefits, then presents life, accident and health coverage and asks for the sale.
Read it like a sales manager and save it with the save_presentation tool, exactly once:
- summary: 3 to 5 plain sentences for the contact's notes: who was on, what they cared about, what was offered, how it ended and the next step (day and time if set).
- the outcome, every objection with the contact's words and the agent's answer, whether and how the agent asked for the sale, the real reasons it didn't close (not just what the contact said, also what the agent missed), the best thing the agent did and one specific thing to try next time.
- a scorecard for each part of the agent's presentation deck, in this order: ${PRES_STAGES.join('; ')}. For each part: was it covered, a 1 to 5 score (5 = clear, confident, connected to the contact's life; 1 = rushed, confusing or skipped the point) and one short note on why. The parts: Opening (rapport, "please take notes", setting the agenda); Grab your letter / Letter recap (the benefits letter they got); About Globe Life (credibility: since 1900, most policyholders, S&P 500, sports partners); No-cost benefits (the free AD&D and member benefits); Catch-up program; Freedom of Choice certificate (funeral assignment, privacy, fast payout); Whole life vs term (100% vs 1% payout, cash value, paid-up); Qualifying information (age, family, job, income, current coverage); Benefit plans (Gold, Silver, Bronze options and price); Health questions; DocuSign (the application and signature).
- an overall 1 to 10 score, about how long it ran, roughly what share of the talking the agent did, the plan offered and chosen, the monthly premium, whether a spouse was on, whether referrals were asked for and how many were given, buying signals, the agent's 3 biggest strengths and 3 most useful improvements.
Plain friendly words, no jargon. Never invent anything that is not in the transcript.`;

export const PRES_TOOL = {
  name: 'save_presentation',
  description: 'Save the presentation notes for the contact and the coaching for the agent.',
  input_schema: {
    type: 'object' as const,
    properties: {
      is_presentation: { type: 'boolean', description: 'false when this was not a real presentation to a contact: the agent alone or only teammates on, a meeting that ended in seconds, office talk, a test, or no coverage talked about. Then the rest can be short.' },
      client_name: { type: 'string', description: "The client's full name as said or shown in the meeting (first and last when heard; first only if that is all). Not the agent's name. Empty if never said." },
      summary: { type: 'string', description: '3 to 5 short plain sentences for the contact notes.' },
      outcome: { type: 'string', enum: [...PRES_OUTCOMES], description: 'Sold = they bought; Follow-up set = a time was set to decide or talk again; No sale = they said no; Unclear = cannot tell.' },
      objections: { type: 'array', items: { type: 'string' }, description: `Objections raised, using these labels when they fit: ${OBJECTIONS.join('; ')}; Uninsurable (health); Wants to shop around; Price too high. Empty if none.` },
      why_not: { type: 'array', items: { type: 'string' }, description: "Up to 4 short reasons it didn't close, each under 15 words, most important first. Include what the agent could have done differently. Empty if sold." },
      close_asked: { type: 'boolean', description: 'Did the agent clearly ask for the sale?' },
      close_how: { type: 'string', description: 'One sentence: how the agent asked for the sale (their words if possible), or what stopped them asking.' },
      products: { type: 'array', items: { type: 'string' }, description: 'Coverage presented or bought, short names (e.g. "Whole life", "Accident", "Cancer", "AD&D no-cost"). Empty if unclear.' },
      went_well: { type: 'string', description: 'One short sentence: the best thing the agent did.' },
      try_next: { type: 'string', description: 'One short, specific sentence: what to try next time on a presentation like this.' },
      exchanges: { ...PLAYBOOK_FIELDS.exchanges, description: 'Each objection and how the agent answered it, in order. saved = they moved on toward buying after it. Empty if none.' },
      stages: { type: 'array', description: 'One entry per part of the deck, in deck order.', items: { type: 'object', properties: {
        stage: { type: 'string', enum: [...PRES_STAGES] }, covered: { type: 'boolean' }, score: { type: 'integer', minimum: 0, maximum: 5, description: '1-5; 0 when not covered' },
        note: { type: 'string', description: 'Under 20 words: what was strong or weak here.' } }, required: ['stage', 'covered', 'score', 'note'] } },
      score: { type: 'integer', minimum: 1, maximum: 10, description: 'Overall presentation score.' },
      minutes: { type: 'integer', description: 'About how many minutes the presentation ran (0 if unknown).' },
      talk_share: { type: 'integer', minimum: 0, maximum: 100, description: 'About what percent of the talking the agent did.' },
      plan_offered: { type: 'string', enum: [...PLANS] }, plan_chosen: { type: 'string', enum: [...PLANS], description: 'None if they did not buy.' },
      monthly: { type: 'number', description: 'Monthly premium quoted or sold in dollars, 0 if none.' },
      spouse: { type: 'boolean', description: 'A spouse or partner was on the presentation.' },
      referrals_asked: { type: 'boolean' }, referrals: { type: 'integer', description: 'How many referrals the contact gave.' },
      signals: { type: 'array', items: { type: 'string' }, description: 'Up to 4 buying signals heard, short.' },
      strengths: { type: 'array', items: { type: 'string' }, description: "The agent's 3 biggest strengths here, each under 15 words." },
      improve: { type: 'array', items: { type: 'string' }, description: '3 specific improvements, each under 15 words, most useful first.' },
      ...FACT_FIELDS,
    },
    required: ['is_presentation', 'stages', 'score', 'minutes', 'talk_share', 'plan_offered', 'plan_chosen', 'monthly', 'spouse', 'referrals_asked', 'referrals', 'signals', 'strengths', 'improve', 'summary', 'outcome', 'objections', 'why_not', 'close_asked', 'close_how', 'products', 'went_well', 'try_next', 'exchanges', 'facts'],
  },
};

const s = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (x: unknown, k: number, n: number) => Array.isArray(x) ? x.map(v => s(v, n)).filter(Boolean).slice(0, k) : [];

export function readPresTool(input: unknown): { note: string; tags: PresTags; notPresentation?: true } | null {
  const x = input as Record<string, unknown> | null;
  if (!x) return null;
  // not a real presentation (George, 2026-11-30: a 21-second meeting and office chatter were listed): not kept
  if (x.is_presentation === false) return { note: '', tags: null as unknown as PresTags, notPresentation: true };
  if (typeof x.summary !== 'string' || !x.summary.trim()) return null;
  const presOutcome = (PRES_OUTCOMES as readonly string[]).includes(String(x.outcome)) ? x.outcome as PresOutcome : 'Unclear';
  return { note: s(x.summary, 1500), tags: {
    kind: 'presentation', presOutcome,
    outcome: presOutcome === 'Sold' ? 'Sold' : presOutcome === 'Follow-up set' ? 'Callback set' : 'Presented',
    objections: list(x.objections, 6, 60), whyNot: presOutcome === 'Sold' ? [] : list(x.why_not, 4, 140),
    closeAsked: x.close_asked === true, closeHow: s(x.close_how, 300), products: list(x.products, 8, 40),
    wentWell: s(x.went_well, 300), tryNext: s(x.try_next, 300), exchanges: readExchanges(x.exchanges), facts: readFacts(x.facts), ...readScorecard(x),
    ...(s(x.client_name, 60) ? { clientName: s(x.client_name, 60) } : {}) } };
}

const num = (x: unknown, lo: number, hi: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined; };
const plan = (x: unknown) => (PLANS as readonly string[]).includes(String(x)) ? x as typeof PLANS[number] : undefined;
/** The scorecard part of Claude's answer (George, 2026-12-02). */
export function readScorecard(x: Record<string, unknown>): Partial<PresTags> {
  if (!Array.isArray(x.stages)) return {};
  const byStage = new Map<string, StageScore>();
  for (const r of x.stages as Record<string, unknown>[]) {
    if (!r || !(PRES_STAGES as readonly string[]).includes(String(r.stage))) continue;
    const covered = r.covered === true;
    byStage.set(String(r.stage), { stage: r.stage as PresStage, covered, score: covered ? num(r.score, 1, 5) ?? 3 : 0, note: s(r.note, 160) });
  }
  const monthly = Number(x.monthly);
  return { v: 2, stages: PRES_STAGES.filter(k => byStage.has(k)).map(k => byStage.get(k)!), score: num(x.score, 1, 10), minutes: num(x.minutes, 0, 300) || undefined,
    talkShare: num(x.talk_share, 0, 100), planOffered: plan(x.plan_offered), planChosen: plan(x.plan_chosen),
    monthly: Number.isFinite(monthly) && monthly > 0 ? Math.round(monthly * 100) / 100 : undefined, spouse: x.spouse === true,
    referralsAsked: x.referrals_asked === true, referrals: num(x.referrals, 0, 50) ?? 0,
    signals: list(x.signals, 4, 100), strengths: list(x.strengths, 3, 140), improve: list(x.improve, 3, 140) };
}

/** A presentation read before Dispatch asked whether it was one, whose notes say it wasn't (George, 2026-11-30). */
export const notAPresentation = (note: string, t: PresTags | null | undefined) =>
  t?.presOutcome === 'Unclear' && /not (actually )?a presentation|no presentation|only attendee|was the only (one|person|attendee)|office (chatter|talk)/i.test(note);

/** The line that goes on the contact's notes. */
export function presNote(note: string, t: PresTags | null | undefined): string {
  if (!note) return '';
  const why = t?.whyNot.length ? ` Why it didn't close: ${t.whyNot.join('; ')}.` : '';
  return `Presentation notes (AI): ${note.replace(/\s+/g, ' ')}${why}`;
}

// ---------- finding the presentations on the calendar ----------
export interface CalAttachment { fileId?: string; fileUrl?: string; title?: string; mimeType?: string }
export interface CalEvent { id: string; summary?: string; description?: string; start?: { dateTime?: string; date?: string };
  attachments?: CalAttachment[]; extendedProperties?: { private?: Record<string, string> }; conferenceData?: unknown; hangoutLink?: string }
export interface Person { id: string; n: string; p: string }   // contact id, "First Last", phone

const GDOC = 'application/vnd.google-apps.document';
/** The Meet documents on an event, transcript first (it has every word), then Gemini's notes. */
export function meetDocs(ev: CalEvent): CalAttachment[] {
  const docs = (ev.attachments ?? []).filter(a => a.fileId && a.mimeType === GDOC && /transcript|notes by gemini|gemini/i.test(a.title ?? ''));
  return docs.sort((a, b) => Number(/transcript/i.test(b.title ?? '')) - Number(/transcript/i.test(a.title ?? '')));
}


// ---------- Meet files that sit on no calendar event (George, 2026-11-30: Heather's presentation) ----------
// An instant meeting ("Meeting started 2026/11/30 14:57 EST - Notes by Gemini", or "abc-defg-hij (2026-11-30 14:57 GMT-5) -
// Transcript") isn't attached to the appointment, so it is paired with the appointment that starts closest to it.
export interface DriveDoc { id: string; name: string; createdTime?: string }
const ZONES: Record<string, number> = { EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10, UTC: 0, GMT: 0 };
/** When the meeting in a Meet file's name started, else about when the file was made (it is made as the meeting ends). */
export function docStart(d: DriveDoc): number {
  const m = /(\d{4})[/-](\d{2})[/-](\d{2})\s+(\d{1,2}):(\d{2})\s*(?:GMT([+-]\d{1,2})(?::?(\d{2}))?|([A-Z]{3,4}))?/.exec(d.name);
  if (m) {
    const off = m[6] !== undefined ? Number(m[6]) + (Number(m[7] ?? 0) / 60) * Math.sign(Number(m[6]) || 1) : m[8] && m[8] in ZONES ? ZONES[m[8]] : -5;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - off * 3_600_000;
  }
  const c = Date.parse(d.createdTime ?? '');
  return Number.isNaN(c) ? 0 : c - 30 * 60_000;
}
const evStart = (e: CalEvent) => Date.parse(e.start?.dateTime ?? '') || 0;
/** Puts loose Meet files on the appointment that starts within 45 minutes of the meeting (closest first). Files no
 *  appointment fits become an event of their own, named after the file, so the agent can pick the contact. Pure. */
/** A Meet file's name without the meeting time and the "- Notes by Gemini" / "- Transcript" ending. A meeting held from
 *  a calendar event is named after it ("Tony Mathews - UPS - (832) 555-0101 - TX - 2026/12/20 16:09 EST - Notes by Gemini"). */
export function docTitleBase(name: string): string {
  return String(name ?? '').replace(/\s*-\s*(transcript|notes by gemini)\s*$/i, '')
    .replace(/\s*-?\s*\(?\d{4}[/-]\d{2}[/-]\d{2}\s+\d{1,2}:\d{2}(\s*(GMT[+-]\d{1,2}(:?\d{2})?|[A-Z]{3,4}))?\)?\s*$/, '').trim();
}
/** The contact a Meet file's own name points to (their phone or full name, as in the appointment's title). An instant
 *  meeting ("Meeting started …", "abc-defg-hij") names nobody: null. */
export function docPerson(name: string, people: Person[]): Person | null {
  const base = docTitleBase(name);
  if (!base || /^meeting started\b/i.test(base) || /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(base)) return null;
  return matchEvent({ id: '', summary: base }, people);
}
/** who: which contact an event (or a file's name, as an event's title) is for. A file whose name names a contact only
 *  goes on that contact's appointment, never on whoever else had the slot (George, 2026-12-21: Tony Mathews's
 *  presentation, moved to Saturday afterwards, landed on Erik Morris's 4 PM no-show). */
export function pairLooseDocs(docs: DriveDoc[], events: CalEvent[], attached: Set<string>, isAppt: (e: CalEvent) => boolean = () => true,
                              who?: (e: CalEvent) => string | null): CalEvent[] {
  const groups = new Map<number, DriveDoc[]>();
  for (const d of docs) {
    if (attached.has(d.id) || !/transcript|notes by gemini/i.test(d.name)) continue;
    const at = docStart(d); if (!at) continue;
    const key = [...groups.keys()].find(k => Math.abs(k - at) <= 5 * 60_000) ?? at;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const out: CalEvent[] = [];
  const used = new Set<string>();
  for (const [at, ds] of groups) {
    const files = ds.map(d => ({ fileId: d.id, title: d.name, mimeType: GDOC }));
    const named = who ? who({ id: '', summary: docTitleBase(ds[0].name) }) : null;
    const near = events.filter(e => !used.has(e.id) && !meetDocs(e).length && evStart(e) && Math.abs(evStart(e) - at) <= 45 * 60_000 && (!named || who?.(e) === named))
      // a contact's appointment beats a work block or reminder at the same time (George, 2026-11-30: "Reset • walk" at 3:00)
      .sort((a, b) => Number(isAppt(b)) - Number(isAppt(a)) || Math.abs(evStart(a) - at) - Math.abs(evStart(b) - at))[0];
    if (near) { used.add(near.id); out.push({ ...near, attachments: [...(near.attachments ?? []), ...files] }); }
    else out.push({ id: `doc-${ds[0].id}`, summary: ds[0].name.replace(/\s*-\s*(transcript|notes by gemini)$/i, ''), start: { dateTime: new Date(at).toISOString() }, attachments: files });
  }
  return out;
}

const d10 = (p: string) => p.replace(/\D/g, '').slice(-10);
const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Which contact a calendar event is for: Dispatch's own event id, else their phone, else their full name in the title. */
export function matchEvent(ev: CalEvent, people: Person[]): Person | null {
  const pr = ev.extendedProperties?.private;
  const id = pr?.contactId || pr?.uid?.replace(/:(appt|callback)$/, '');
  if (id) { const hit = people.find(p => p.id === id); if (hit) return hit; }
  const text = `${ev.summary ?? ''} ${ev.description ?? ''}`;
  const digits = (text.match(/\d[\d\s().-]{8,}\d/g) ?? []).map(d10).filter(d => d.length === 10);
  for (const d of digits) { const hit = people.find(p => d10(p.p) === d); if (hit) return hit; }
  const title = norm(ev.summary ?? '');
  const named = people.filter(p => p.n.trim().includes(' ') && title.includes(norm(p.n)));
  return named.length === 1 ? named[0] : null;
}

/** A Meet event that is clearly a client presentation even though the contact isn't on this Dispatch: a phone number in
 *  the title, or a title that is just a person's name ("Kellie Kaymark"). Team meetings, trainings and the like are not. */
export function guessPerson(ev: CalEvent): Person | null {
  const title = (ev.summary ?? '').trim();
  if (!title || /\b(meeting|team|training|sync|stand ?up|interview|huddle|call with|webinar|onboarding|review|1:1|one on one|class|zoom|office)\b/i.test(title)) return null;
  const phone = (title.match(/\d[\d\s().-]{8,}\d/g) ?? []).map(d10).find(d => d.length === 10) ?? '';
  const name = title.split(/\s+[-–|]\s+/)[0].replace(/[^A-Za-z' .-]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = name.split(' ').filter(Boolean);
  if (phone) return { id: '', n: name || title, p: phone };
  return words.length >= 2 && words.length <= 4 && words.every(w => /^[A-Z][A-Za-z'.-]*$/.test(w)) && title.length < 60 ? { id: '', n: name, p: '' } : null;
}

// ---------- sums for the Coaching tab ----------
export interface PresRow { id: string; at: number; phone: string; title: string; note: string; tags: PresTags | null; doc?: string }
export function presSums(rows: PresRow[]) {
  const t = rows.filter(r => r.tags).map(r => r.tags!);
  const count = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n); };
  return {
    total: t.length, sold: t.filter(x => x.presOutcome === 'Sold').length, followUp: t.filter(x => x.presOutcome === 'Follow-up set').length,
    noSale: t.filter(x => x.presOutcome === 'No sale').length, asked: t.filter(x => x.closeAsked).length,
    objections: count(t.flatMap(x => [...new Set(x.objections)])),
    whyNot: count(t.flatMap(x => x.whyNot)),
    ...scoreSums(t),
  };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** The scorecard numbers across presentations (George, 2026-12-02: "which slides the agent was strong"). */
export function scoreSums(t: PresTags[]) {
  const sc = t.filter(x => x.v === 2 && x.stages?.length);
  const stages = PRES_STAGES.map(stage => {
    const rows = sc.map(x => x.stages!.find(y => y.stage === stage)).filter(Boolean) as StageScore[];
    const cov = rows.filter(r => r.covered);
    return { stage, seen: rows.length, covered: cov.length, avg: avg(cov.map(r => r.score)), notes: cov.filter(r => r.note).map(r => r.note) };
  });
  const rated = stages.filter(x => x.avg != null && x.covered >= 1);
  // ranked with a pull toward 3, so a slide scored once doesn't outrank one scored well many times
  const fair = (x: { avg: number | null; covered: number }) => (x.avg! * x.covered + 3) / (x.covered + 1);
  const byAvg = [...rated].sort((a, b) => fair(b) - fair(a));
  const plans = PLANS.filter(p => p !== 'None').map(p => {
    const rows = sc.filter(x => x.planOffered === p);
    return { plan: p, offered: rows.length, sold: rows.filter(x => x.presOutcome === 'Sold').length, monthly: avg(rows.map(x => x.monthly ?? 0).filter(m => m > 0)) };
  }).filter(p => p.offered);
  // each objection: how often it was turned around, and the best answer that did it
  const ex = t.flatMap(x => x.exchanges);
  const objAnswers = [...new Set(ex.map(e => e.objection))].map(o => {
    const rows = ex.filter(e => e.objection === o);
    const saved = rows.filter(e => e.result === 'saved');
    return { objection: o, n: rows.length, saved: saved.length, best: (saved[0] ?? null) };
  }).sort((a, b) => b.n - a.n);
  const sold = sc.filter(x => x.presOutcome === 'Sold');
  return {
    scored: sc.length, stages, strongest: byAvg.slice(0, 3), weakest: byAvg.slice(-3).reverse().filter(x => !byAvg.slice(0, 3).includes(x)),
    skipped: stages.filter(x => x.seen && x.covered / x.seen < 0.5).map(x => x.stage),
    avgScore: avg(sc.map(x => x.score ?? 0).filter(Boolean)), avgMinutes: avg(sc.map(x => x.minutes ?? 0).filter(Boolean)),
    avgTalk: avg(sc.map(x => x.talkShare ?? -1).filter(n => n >= 0)),
    referralsAsked: sc.filter(x => x.referralsAsked).length, referrals: sc.reduce((a, x) => a + (x.referrals ?? 0), 0),
    spouse: sc.filter(x => x.spouse).length, spouseSold: sc.filter(x => x.spouse && x.presOutcome === 'Sold').length,
    soldMonthly: sold.reduce((a, x) => a + (x.monthly ?? 0), 0),
    askedSold: t.filter(x => x.closeAsked && x.presOutcome === 'Sold').length, notAskedSold: t.filter(x => !x.closeAsked && x.presOutcome === 'Sold').length,
    plans, objAnswers, signals: countBy(sc.flatMap(x => x.signals ?? [])),
  };
}
function countBy(xs: string[]) { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n); }

/** Presentations as plain lines for Claude (the weekly note and Ask the coach). */
export function presForClaude(rows: PresRow[]): string {
  const lines = rows.filter(r => r.tags).slice(-20).map(r => { const t = r.tags!;
    return `- ${t.presOutcome}; asked for the sale: ${t.closeAsked ? 'yes' : 'no'} (${t.closeHow}); objections: ${t.objections.join(', ') || 'none'}; why not: ${t.whyNot.join('; ') || '-'}; went well: ${t.wentWell}; try next: ${t.tryNext}`; });
  return lines.length ? `Video presentations (${lines.length}):\n${lines.join('\n')}` : '';
}

// ---------- matching a presentation to its contact by the name said on it (George, 2026-12-05) ----------
// Pairing a Meet file with the appointment closest in time put presentations on the wrong contact when the time
// slots didn't line up (Mass Ndao on Nelson Shendow's appointment, James Yates on Ashanti Muhammad's).

const W = (t: string) => t.toLowerCase().replace(/[^a-z' -]+/g, ' ').replace(/'/g, '').trim().split(/[\s-]+/).filter(Boolean);
/** The client's name from Claude's notes: "George presented to Mass Ndao, …", "Jimmy Fields, a former …". */
export function nameFromNote(note: string): string {
  const n = String(note ?? '');
  const NAME = "([A-Z][A-Za-z'’-]+(?: [A-Z][A-Za-z'’-]+){0,2})";
  const m = n.match(new RegExp(`\\b(?:presented to|met with|met|followed up with|spoke with|talked with|walked)\\s+${NAME}`));
  if (m) return m[1];
  const st = n.match(new RegExp(`^${NAME}(?:,| is | joined| was )`));
  return st ? st[1] : '';
}
const close = (a: string, b: string) => {
  if (a === b) return true;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;   // Cam / Cameron
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
  let i = 0, j = 0, miss = 0;                                                                 // one letter off (Earnest / Ernest)
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++miss > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return miss + (a.length - i) + (b.length - j) <= 1;
};
/** The one contact whose name fits the name said on the call; null when none or more than one fit. */
/** The contact a presentation is with, from the names said or shown in its transcript (George, 2026-12-15: "match them
 *  using names in the presentation always if possible"). A contact counts when both first and last name come up (Meet
 *  transcripts label each speaker, so the client's name is usually there many times). The best one wins only when it
 *  clearly beats the next; a common first name with no last name never matches. */
export function personInText(text: string, people: Person[], skip: string[] = []): Person | null {
  const counts = new Map<string, number>();
  for (const w of W(text)) counts.set(w, (counts.get(w) ?? 0) + 1);
  const no = new Set(skip.flatMap(W));
  const scored: { p: Person; score: number }[] = [];
  for (const p of people) {
    const x = W(p.n); if (x.length < 2) continue;
    const first = x[0], last = x[x.length - 1];
    if (last.length < 3 || no.has(last)) continue;
    const f = counts.get(first) ?? 0, l = counts.get(last) ?? 0;
    if (!f || !l) continue;
    scored.push({ p, score: Math.min(f, 5) + l * 2 });
  }
  scored.sort((a, b) => b.score - a.score);
  const [a, b] = scored;
  if (!a || a.score < 4) return null;
  if (b && b.score * 1.5 > a.score) return null;   // two contacts about as likely: let the agent pick
  return a.p;
}

export function personByName(name: string, people: Person[]): Person | null {
  const w = W(name);
  if (w.length < 2) return null;                    // a first name alone is too weak across thousands of contacts
  const first = w[0], last = w[w.length - 1];
  const exact = people.filter(p => { const x = W(p.n); return x.length >= 2 && x[0] === first && x[x.length - 1] === last; });
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const near = people.filter(p => { const x = W(p.n); return x.length >= 2 && close(x[x.length - 1], last) && close(x[0], first); });
  return near.length === 1 ? near[0] : null;
}
