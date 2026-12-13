// Spotter extras (George, 2026-12-12, ideas 5–7): quiz mode, conflicting sources, and the FAQ from recorded presentations.
// Pure helpers here; the routes are /api/arc/quiz, /api/arc/conflicts and /api/arc/faq.
import type { PresTags } from '../meet/present';

// ---------- quiz ----------
export const QUIZ_KEY = 'dispatch-arc-quiz';
export interface QuizQ { q: string; options: string[]; answer: number; why: string; source?: string }
export interface QuizScore { agent: string; topic: string; score: number; of: number; at: number; missed: string[] }

export const QUIZ_TOPICS = ['Automatic trials', 'Diabetes and insulin', 'Heart, stroke and blood thinners', 'High blood pressure', 'Cancer',
  'Height and weight (build)', 'Lungs: COPD, asthma, oxygen', 'Mental health and medications', 'Drugs, alcohol and DUIs', 'Questionnaires: which one when',
  'Policy rules and riders', 'Objections and rebuttals', 'Referrals', 'Commissions and bonuses'];

export const QUIZ_SYSTEM = `You write short practice quizzes for American Income Life agents from their own training guides.
Write exactly 5 multiple-choice questions using ONLY facts stated in the passages. Each has 4 options and one correct answer.
Make them practical (what would you do with this client), not trivia about the guide's wording. Vary which option is correct.
Reply with JSON only, no other text: {"questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"why":"one sentence, with the rule","source":"the passage's Source title"}]}`;

/** The questions from Claude's reply; bad ones are dropped. */
export function parseQuiz(raw: string): QuizQ[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let v: unknown;
  try { v = JSON.parse(m[0]); } catch { return []; }
  const qs = (v as { questions?: unknown[] })?.questions;
  if (!Array.isArray(qs)) return [];
  return qs.flatMap(x => {
    const o = x as Partial<QuizQ>;
    if (typeof o.q !== 'string' || !Array.isArray(o.options) || o.options.length < 2 || typeof o.answer !== 'number' || o.answer < 0 || o.answer >= o.options.length) return [];
    return [{ q: o.q, options: o.options.map(String).slice(0, 5), answer: o.answer, why: String(o.why ?? ''), ...(o.source ? { source: String(o.source) } : {}) }];
  }).slice(0, 5);
}

// ---------- conflicting sources ----------
export const CONFLICTS_KEY = 'dispatch-arc-conflicts';
export interface ArcConflict { id: string; topic: string; claim: string; sides: { source: string; says: string }[]; at: number; settled?: { answer: string; by: string; at: number } }

export const CONFLICT_TOPICS = ['insulin diabetes trial', 'diabetes oral medication metformin A1C', 'stroke TIA blood thinner Plavix', 'heart attack stent bypass',
  'high blood pressure medication trial', 'atrial fibrillation irregular heartbeat', 'congestive heart failure', 'cancer remission years',
  'COPD emphysema oxygen inhaler', 'asthma', 'sleep apnea CPAP', 'kidney disease dialysis', 'hepatitis liver cirrhosis', 'HIV',
  'depression anxiety bipolar schizophrenia', 'drug use marijuana', 'alcohol treatment DUI', 'felony arrest probation', 'height weight build chart decline',
  'automatic decline list', 'automatic trial list', 'seizures epilepsy', 'multiple sclerosis Parkinson', 'lupus rheumatoid arthritis',
  'nursing home wheelchair', 'pregnancy', 'child coverage juvenile', 'tobacco nicotine smoker rates', 'questionnaire required', 'cash with application money upfront'];

export const CONFLICT_SYSTEM = `You check an insurance agency's training guides for places where two sources disagree.
You get passages about one underwriting topic. Find real contradictions only: two sources giving different rules, time windows, ages, amounts or outcomes for the same situation.
Ignore differences in wording, one source simply having more detail, or rules about different products or situations.
Reply with JSON only: {"conflicts":[{"claim":"short name of the rule in question","sides":[{"source":"Source title","says":"what it says, short"},{"source":"...","says":"..."}]}]}
Reply {"conflicts":[]} when they agree.`;

export function parseConflicts(raw: string, topic: string, now: number): ArcConflict[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const cs = (JSON.parse(m[0]) as { conflicts?: { claim?: string; sides?: { source?: string; says?: string }[] }[] }).conflicts ?? [];
    return cs.filter(c => c.claim && Array.isArray(c.sides) && c.sides.length >= 2).map(c => ({
      id: conflictId(topic, c.claim!), topic, claim: String(c.claim), at: now,
      sides: c.sides!.map(s => ({ source: String(s.source ?? ''), says: String(s.says ?? '') })).slice(0, 4),
    }));
  } catch { return []; }
}

export function conflictId(topic: string, claim: string): string {
  let h = 2166136261;
  for (const ch of `${topic}|${claim.toLowerCase().replace(/\W+/g, ' ').trim()}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return `c${(h >>> 0).toString(36)}`;
}

/** George's ruling, saved as a Spotter source that wins over the guides. */
export const settledDoc = (c: ArcConflict, answer: string) => ({
  title: `George's ruling: ${c.claim}`,
  text: `When the guides disagree on "${c.claim}" (${c.topic}), use this: ${answer}\n\nWhat the sources said:\n${c.sides.map(s => `- ${s.source}: ${s.says}`).join('\n')}`,
});

// ---------- FAQ from recorded presentations ----------
export const FAQ_PART = 'g:faq-presentations';
export const FAQ_TITLE = 'Presentation FAQ: what clients ask on our presentations and what works';

export interface FaqRow { said: string; answer: string; result: string; sold: boolean; topic: string }

/** What clients said on the team's presentations, with the agent's answer and how it went. No names. */
export function faqRows(rows: { tags: PresTags }[]): FaqRow[] {
  const out: FaqRow[] = [];
  for (const r of rows) {
    const sold = r.tags.presOutcome === 'Sold';
    for (const e of r.tags.exchanges ?? []) {
      const said = (e.contactSaid ?? '').trim();
      if (said.length < 8) continue;
      out.push({ said: said.slice(0, 300), answer: (e.agentSaid ?? '').trim().slice(0, 400), result: String(e.result ?? ''), sold, topic: String(e.objection ?? '') });
    }
  }
  return out;
}

export const FAQ_SYSTEM = `You write a Frequently Asked Questions guide for American Income Life agents from what clients actually said on the team's recorded presentations.
Group the clients' questions and concerns into clear FAQ entries (most common first, up to 40). For each:
### The question, in the client's everyday words
How often it came up. Then the best answer, built from what our agents said when it worked (marked saved, or on a presentation that sold). Keep it short and sayable.
Never include client or agent names, phone numbers or other personal details.`;

export function faqPrompt(rows: FaqRow[]): string {
  return `${rows.length} things clients said on presentations (client said → agent answered [result, whether the presentation sold]):\n\n` +
    rows.slice(0, 1200).map(r => `- ${r.topic ? `(${r.topic}) ` : ''}"${r.said}" → "${r.answer}" [${r.result || 'unknown'}${r.sold ? ', sold' : ''}]`).join('\n');
}
