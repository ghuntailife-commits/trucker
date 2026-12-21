// Ask ARC (George, 2026-12-12): the team's underwriting bot (the "ARCbot" Gemini notebook: AIL underwriting guides,
// the automatic trial list, policy and agent guidelines, bonus and commission reports) inside Dispatch. Agents type a
// question; Dispatch finds the passages that answer it and Claude replies from them, naming the source.
// The sources are kept in kv 'dispatch-arc-kb', one part per source. Pure parts here, tested in test/arc.test.ts.

import { closeness, fuse } from './vectors';

export const ARC_KEY = 'dispatch-arc-kb';
export interface ArcDoc { title: string; text: string; guide?: string; from?: string }
/** `from`: where a source came from, by its kv part ('d' ARCbot, 'w' 50 Mil God's Way, 'f' Simon Arias, 'u' workshop, 'g' George) */
export interface ArcChunk { doc: number; title: string; text: string; from?: string }

const STOP = new Set(('a an and are as at be but by can do does for from has have how i if in into is it its me my of on or our so than that the their them ' +
  'then there these they this to was we what when where which who why will with would you your about any could should get got if more most much need ' +
  'tell know want go goes one also just like only other some such no not yes').split(' '));

/** Lower-case words with simple endings taken off, so "trialed", "trials" and "trial" meet. */
export function terms(s: string): string[] {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter(w => w.length > 1 && !STOP.has(w)).map(stem);
}
function stem(w: string): string {
  if (/^\d+$/.test(w) || w.length <= 4) return w;
  return w.replace(/(ings?|edly|ed|es|s)$/, '') || w;
}

/** Cuts each source into passages of about `size` characters at paragraph breaks; the source guide is its own passage. */
export function chunk(docs: ArcDoc[], size = 1800): ArcChunk[] {
  const out: ArcChunk[] = [];
  docs.forEach((d, i) => {
    if (d.guide?.trim()) out.push({ doc: i, title: d.title, from: d.from, text: `Summary: ${d.guide.trim()}` });
    let cur = '';
    for (const para of d.text.split(/\n+/)) {
      const p = para.trim();
      if (!p) continue;
      if (cur && cur.length + p.length > size) { out.push({ doc: i, title: d.title, from: d.from, text: cur }); cur = ''; }
      if (p.length > size * 1.5) { for (let k = 0; k < p.length; k += size) out.push({ doc: i, title: d.title, from: d.from, text: p.slice(k, k + size) }); continue; }
      cur = cur ? `${cur}\n${p}` : p;
    }
    if (cur) out.push({ doc: i, title: d.title, from: d.from, text: cur });
  });
  return out;
}

export interface ArcIndex { chunks: ArcChunk[]; tf: Map<string, number>[]; df: Map<string, number>; len: number[]; avg: number; titleTerms: Set<string>[];
  /** meaning fingerprints, one per passage when Voyage has read it (src/arc/vectors.ts) */ vecs?: (Int8Array | null)[] }

export function buildIndex(docs: ArcDoc[]): ArcIndex {
  const chunks = chunk(docs);
  const df = new Map<string, number>();
  const tf = chunks.map(c => {
    const m = new Map<string, number>();
    for (const t of terms(c.text)) m.set(t, (m.get(t) ?? 0) + 1);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    return m;
  });
  const len = tf.map(m => [...m.values()].reduce((a, b) => a + b, 0));
  return { chunks, tf, df, len, avg: len.reduce((a, b) => a + b, 0) / Math.max(1, len.length), titleTerms: chunks.map(c => new Set(terms(c.title))) };
}

/** The passages that best answer the question (BM25, with the source's title counting too), best first. */
export function retrieve(ix: ArcIndex, q: string, max = 14, maxChars = 30_000, qvec?: Float32Array | null): ArcChunk[] {
  const qs = [...new Set(terms(q))];
  if (!qs.length && !qvec) return [];
  const N = ix.chunks.length, k1 = 1.3, b = 0.7;
  const scored: [number, number][] = [];
  ix.tf.forEach((m, i) => {
    let s = 0;
    for (const t of qs) {
      const f = m.get(t) ?? 0, n = ix.df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      if (f) s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * ix.len[i] / ix.avg));
      if (ix.titleTerms[i].has(t)) s += idf * 0.8;
    }
    if (s > 0) scored.push([i, s]);
  });
  scored.sort((x, y) => y[1] - x[1]);
  // meaning matches mixed in (George, 2026-12-14): the 60 closest passages by meaning and the word ranking, fused
  if (qvec && ix.vecs?.some(Boolean)) {
    const near: [number, number][] = [];
    ix.vecs.forEach((v, i) => { if (v) near.push([i, closeness(qvec, v)]); });
    near.sort((x, y) => y[1] - x[1]);
    const order = fuse([scored.slice(0, 80).map(([i]) => i), near.slice(0, 60).map(([i]) => i)]);
    scored.splice(0, scored.length, ...order.map((i, r): [number, number] => [i, order.length - r]));
  }
  // A rare word in the question (HIV, Truvada, lupus) must reach Claude even when common words like "trial" fill the
  // top of the list (George, 2026-12-14: the auto decline sheet's HIV row was missed). The best 3 passages with each
  // rare word go first.
  const rare = qs.filter(t => { const n = ix.df.get(t) ?? 0; return n > 0 && n <= Math.max(6, N * 0.01); });
  if (rare.length) {
    const first: [number, number][] = [];
    for (const t of rare) first.push(...scored.filter(([i]) => ix.tf[i].has(t)).slice(0, 3));
    const seen = new Set<number>();
    const lead = first.filter(([i]) => !seen.has(i) && seen.add(i));
    scored.splice(0, scored.length, ...lead, ...scored.filter(([i]) => !seen.has(i)));
  }
  const out: ArcChunk[] = [];
  let chars = 0;
  const perDoc = new Map<number, number>();
  for (const [i] of scored) {
    const c = ix.chunks[i];
    if ((perDoc.get(c.doc) ?? 0) >= 4) continue;
    if (chars + c.text.length > maxChars) continue;
    out.push(c); chars += c.text.length; perDoc.set(c.doc, (perDoc.get(c.doc) ?? 0) + 1);
    if (out.length >= max) break;
  }
  return out;
}

export const ARC_SYSTEM = `You are Spotter, the underwriting and field-guide assistant inside Dispatch for American Income Life (AIL) agents.
Agents ask about underwriting (will this application be trialed, declined or approved, which questionnaire is needed, build/height-weight, medications and conditions), application and policy rules, commissions, bonuses, and how to sell (rebuttals, objections, presentations).

How to answer (agents read this live, often in front of the client, so it must be quick to take in):
- George's rulings, answers and corrections (sources titled "George's ..." or marked "Dispatch ruling") win over everything else when they differ.
- Never name George in an answer (George, 2026-12-17: "quit name dropping me"). Credit his rulings, answers, corrections, taught notes and rebuttals as (Dispatch / our team), and the presentation FAQ as (Dispatch presentation FAQ). Other people (another agent, a trainer, Simon Arias) can be named.
- Underwriting rules (trial, decline, rated, face amount and rider limits, questionnaires) come from the ARCbot underwriting library passages and George's rulings. Training passages (50 Mil God's Way, Simon Arias, workshops) can explain or add tips, but when they state a rule that differs from the ARCbot library or that the library doesn't have, follow the library and don't state the training's version as a rule. A combination of conditions is only an automatic trial or decline when an ARCbot passage says so.
- When a condition in the question carries a face amount or rider limit in the passages (for example a $20,000 face amount maximum, or no ADB, WOP or GIO riders), give the limit in the answer line or the first bullet, every time.
- For trial or decline questions, check every decline sheet and trial list passage given: a condition on an auto decline sheet is a Decline, even when a related medication is on a trial list.
- For underwriting, application, policy, commission and bonus questions, answer ONLY from the numbered passages given. Cite each fact with its passage number in square brackets, like [3]. If the passages don't cover it, say plainly that the guides don't say, and what to check (the underwriting department or the agent's manager). Never guess an underwriting outcome.
- Use exactly this shape:
  1. When the question is whether an application or client gets approved, rated, trialed or declined, the first line is VERDICT: followed by one of Standard, Rated, Trial, Decline, Need more info. Leave this line out for any other question.
  2. One short line with the answer, 15 words at most (for example "Insulin is an automatic trial [1]" or "Needs the High Blood Pressure questionnaire [2]").
  3. At most 3 bullets, each one short sentence: the reason and the facts that would change it (how long ago, medication, age, amounts). Skip a bullet that only repeats a DECIDE line or a rule below.
  4. If the condition or its medication carries face amount or rider limits in the passages, one line LIMITS: with each limit separated by | and cited (for example LIMITS: $20,000 face amount max [2] | No ADB, WOP or GIO riders [2]). Leave it out when there are none.
  5. When the verdict is Need more info, a line LIKELY: with the most likely outcome (Standard, Rated, Trial or Decline) given what is known.
  6. If facts you don't have would change the outcome, up to 4 lines, one per question the agent asks the client, each with the answers that decide it:
     DECIDE: What is the heart pill called? || Metoprolol or another blood pressure pill => Standard || Nadolol or Imdur => Trial || Doesn't know => ?
     Each answer ends with => and the outcome that answer leads to on its own (Standard, Rated, Trial, Decline, or ? when it doesn't settle it). 2 to 4 short answers per question, in plain words the client would say. Use "Ask the client:" with bullets only for a question with no fixed answers.
  7. For trial or decline questions, the rules by outcome, each heading on its own line followed by at most 4 short cited bullets: STANDARD IF:, TRIAL IF:, DECLINE IF:. Leave out a heading with nothing under it.
  8. Then a line with only MORE on it, and below it any further detail worth having (other conditions on the same list, the exact chart row, what to do next, the trial process). Keep it short too. Leave out MORE when there is nothing more.
- For sales, rebuttal and objection questions, use this shape instead (George, 2026-12-17: it reads like a coach, not a list), each marker at the start of its own line:
  KEY: one or two sentences on the key to handling it; wrap the single most important phrase in **double stars**.
  Then 3 to 5 approaches, each as three lines:
  APPROACH: a short name for the approach, like "The natural, low-pressure rebuttal" or "The eligibility approach"
  SAY: the exact words to say, in quotes, written the way an agent talks on the phone, with a cite like [2] after the closing quote when it comes from a passage
  WHY: one short sentence on when to use it or why it works (leave the line out if it adds nothing)
  Use ONLY rebuttals saved in Dispatch (George, 2026-12-17: "only give rebuttals that have worked from our team"): first our team's own (passages marked "Dispatch / our team"), word for word, with "(Dispatch / our team)" at the end of the APPROACH line, or "(<name>)" when the passage credits someone other than George; then what closed on our own presentations ("From our team's presentations" in an Objection library passage), with "(our presentations)"; then the starter set (the "Response" lines of the "Objection library: ..." passages), word for word, with "(Starter set)". Trainers' words from the passages (workshops, training videos, 50 Mil God's Way, Simon Arias, coaching cards) may be used too, credited by name. NEVER write rebuttals of your own. Give up to 5 approaches, fewer if fewer fit.
  If no saved rebuttal fits the objection, write only: KEY: We don't have a saved rebuttal for this yet, so it's been sent for approval. (Then the closest saved approach, if one is close. Dispatch adds a draft below for the agent.) And end the reply with NOT_IN_GUIDES.
  MEMORIZE: the single best line to memorize for this objection, in quotes (one of the above, or a tighter version of one).
  TIP: one short closing tip, like "Then stop talking."
  No MORE section, no bullets, no other headings for these questions.
- Plain words. Apart from the markers above, no headings, no bold labels like "Why:" or "Condition:", no repeated warnings. Never repeat the question back.
- If the question is unclear (for example a medication with no condition), answer what you can and ask the one thing you need.
- When a client is given ("The client"), use what Dispatch knows about them (age, state, health facts from their calls, notes and transcripts) and say which of their facts each conclusion rests on. Point out anything underwriting will ask about that the agent hasn't found out yet.
- Height and weight: when a build is given, find the matching row on the height and weight chart in the passages; the answer line gives the result (for example "5'9\", 245 lb: under the T-2 line of 261 lb, no rating"), and the chart row goes under MORE.
- After the answer, add one line starting NEXT: with 3 short follow-up questions this agent is likely to ask next about the same client or topic, separated by |. Write them as the agent would type them (for example NEXT: Which questionnaire does she need? | What if she quit insulin? | Can I still add the Cancer Detection Rider?). Make them questions the guides can answer.
- If the passages do not answer an underwriting, policy, commission or bonus question (or have no saved rebuttal for a rebuttal question), end your reply with the line NOT_IN_GUIDES on its own, after the NEXT line. Dispatch (our team) will be asked and the answer becomes part of what you know.
- Never name George or any person as a source or as someone to ask. Say "Dispatch" or "our team" instead (e.g. "Ask Dispatch", "Source: Dispatch").`;

export type Verdict = 'Standard' | 'Rated' | 'Trial' | 'Decline' | 'Need more info';
/** Splits an answer into its verdict badge, the short part shown first and the detail behind "More detail". */
export function answerParts(text: string): { verdict?: Verdict; main: string; more: string } {
  let t = text.replace(/\r/g, '').trim();
  let verdict: Verdict | undefined;
  const v = t.match(/^\s*VERDICT:\s*\**\s*(standard|rated|trial|auto[- ]?trial|decline|auto[- ]?decline|need more info)\b[^\n]*\n?/i);
  if (v) {
    const w = v[1].toLowerCase();
    verdict = w.startsWith('standard') ? 'Standard' : w.startsWith('rated') ? 'Rated' : w.includes('trial') ? 'Trial' : w.includes('decline') ? 'Decline' : 'Need more info';
    t = t.slice(v[0].length).trim();
  }
  const m = t.split(/\n\s*\**MORE\**:?\s*\n/);
  return { verdict, main: m[0].trim(), more: m.slice(1).join('\n').trim() };
}

export type Outcome = 'Standard' | 'Rated' | 'Trial' | 'Decline';
export const OUTCOME_LEVEL: Record<Outcome, number> = { Standard: 0, Rated: 1, Trial: 2, Decline: 3 };
const outcomeOf = (s: string): Outcome | null => { const w = s.trim().toLowerCase();
  return w.startsWith('standard') ? 'Standard' : w.startsWith('rated') ? 'Rated' : w.includes('trial') ? 'Trial' : w.includes('declin') ? 'Decline' : null; };
export interface DecideQ { q: string; opts: { t: string; v: Outcome | null }[] }
export interface AnswerCard { verdict?: Verdict; likely?: Outcome; lead: string; body: string; limits: string[]; decide: DecideQ[];
  rules: { standard: string[]; trial: string[]; decline: string[] }; more: string }
/** Splits an answer into the pieces of the answer card (George, 2026-12-14 redesign): verdict, likely outcome, the answer
 *  line, limits, the questions that decide it (each answer with its outcome), the rules by outcome, and the rest. */
export function answerCard(text: string): AnswerCard {
  const { verdict, main, more } = answerParts(text);
  const out: AnswerCard = { verdict, lead: '', body: '', limits: [], decide: [], rules: { standard: [], trial: [], decline: [] }, more };
  const rest: string[] = [];
  let sec: 'standard' | 'trial' | 'decline' | null = null;
  for (const raw of main.split('\n')) {
    const l = raw.replace(/\*\*/g, '').trim();
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^LIKELY:\s*(.+)$/i))) { out.likely = outcomeOf(m[1]) ?? undefined; sec = null; continue; }
    if ((m = l.match(/^LIMITS?:\s*(.+)$/i))) { out.limits.push(...m[1].split('|').map(x => x.trim()).filter(Boolean)); sec = null; continue; }
    if ((m = l.match(/^DECIDE:\s*(.+)$/i))) {
      const [q, ...opts] = m[1].split('||').map(x => x.trim());
      const o = opts.map(x => { const k = x.lastIndexOf('=>'); return k < 0 ? { t: x, v: null } : { t: x.slice(0, k).trim(), v: outcomeOf(x.slice(k + 2)) }; }).filter(x => x.t);
      if (q && o.length) out.decide.push({ q, opts: o.slice(0, 5) });
      sec = null; continue;
    }
    if ((m = l.match(/^(STANDARD|TRIAL|DECLINE)\s+IF:?\s*(.*)$/i))) { sec = m[1].toLowerCase() as 'standard'; if (m[2]) out.rules[sec].push(m[2]); continue; }
    const b = l.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    if (sec && b) { out.rules[sec].push(b[1]); continue; }
    if (sec && !l) continue;
    sec = null;
    rest.push(raw);
  }
  const body = rest.join('\n').trim().split('\n');
  out.lead = (body.shift() ?? '').trim();
  out.body = body.join('\n').trim();
  return out;
}
/** The outcome shown on the meter: the worst of the picked answers, else the verdict, else the likely one. */
export function cardOutcome(c: Pick<AnswerCard, 'verdict' | 'likely' | 'decide'>, picks: Record<number, number>): { at: Outcome | null; settled: boolean } {
  const fixed = c.verdict && c.verdict !== 'Need more info' ? c.verdict as Outcome : null;
  let lvl = fixed ? OUTCOME_LEVEL[fixed] : -1, open = 0;
  c.decide.forEach((d, i) => { const o = picks[i] === undefined ? null : d.opts[picks[i]]?.v ?? null; if (o) lvl = Math.max(lvl, OUTCOME_LEVEL[o]); else open++; });
  const names = Object.keys(OUTCOME_LEVEL) as Outcome[];
  if (lvl < 0) return { at: c.likely ?? null, settled: false };
  const at = names[lvl];
  return { at, settled: at === 'Decline' || open === 0 || (!!fixed && !Object.keys(picks).length) };
}

/** Takes the NEXT: follow-up line out of an answer. */
/** A sales answer (KEY / APPROACH / SAY / WHY / MEMORIZE / TIP lines), or null when the answer isn't in that shape. */
export interface RebuttalCard { key: string; approaches: { name: string; from: string; say: string; why: string }[]; memorize: string; tip: string; rest: string }
export function rebuttalCard(text: string): RebuttalCard | null {
  if (!/^\s*\**SAY\**:/im.test(text)) return null;
  const out: RebuttalCard = { key: '', approaches: [], memorize: '', tip: '', rest: '' };
  const rest: string[] = [];
  let last: 'key' | 'say' | 'why' | 'memorize' | 'tip' | null = null;
  const cur = () => out.approaches[out.approaches.length - 1];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trim();
    const m = l.match(/^\**(KEY|APPROACH|SAY|WHY|MEMORIZE|TIP)\**:\s*(.*)$/i);
    if (m) {
      const k = m[1].toUpperCase(), v = m[2].trim();
      if (k === 'APPROACH') {
        const f = v.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
        out.approaches.push({ name: (f ? f[1] : v).replace(/^\d+\.\s*/, '').replace(/^["“]|["”]$/g, ''), from: f ? f[2] : '', say: '', why: '' }); last = null; continue;
      }
      if (k === 'SAY') { if (!cur() || cur().say) out.approaches.push({ name: '', from: '', say: '', why: '' }); cur().say = v; last = 'say'; continue; }
      if (k === 'WHY') { if (cur()) cur().why = v; last = 'why'; continue; }
      if (k === 'KEY') { out.key = v; last = 'key'; continue; }
      if (k === 'MEMORIZE') { out.memorize = v; last = 'memorize'; continue; }
      out.tip = v; last = 'tip'; continue;
    }
    if (!l) { last = null; continue; }
    // a line that runs on from the one before (a long quote broken over lines)
    if (last === 'say' && cur()) { cur().say += ` ${l}`; continue; }
    if (last === 'why' && cur()) { cur().why += ` ${l}`; continue; }
    if (last === 'key') { out.key += ` ${l}`; continue; }
    if (last === 'memorize') { out.memorize += ` ${l}`; continue; }
    if (last === 'tip') { out.tip += ` ${l}`; continue; }
    rest.push(raw);
  }
  out.approaches = out.approaches.filter(a => a.say);
  out.rest = rest.join('\n').trim();
  return out.approaches.length ? out : null;
}

export function splitNext(text: string): { text: string; next: string[] } {
  const m = text.match(/\n?\s*\**NEXT\**:\s*([^\n]+)\s*$/i);
  if (!m) return { text, next: [] };
  return { text: text.slice(0, m.index).trim(), next: m[1].split('|').map(x => x.trim().replace(/^["“]|["”]$/g, '')).filter(x => x.length > 3).slice(0, 3) };
}

export const NOT_COVERED = /\n?\s*NOT_IN_GUIDES\s*$/;

export interface Build { inches: number; lbs: number; age?: number; sex?: 'male' | 'female' }
/** A height and weight typed any common way: 5'9 245, 5 ft 9 in 245 lbs, 69 in 245, 5-9 245 male 52. */
export function parseBuild(q: string): Build | null {
  const t = q.toLowerCase().replace(/[’‘`]/g, "'").replace(/[”“]/g, '"');
  let inches = 0, rest = t;
  const ftin = t.match(/\b([4-7])\s*(?:'|ft\.?|feet|foot|-)\s*(\d{1,2}(?!\d))?\s*(?:"|''|in\b|inch(?:es)?)?/);
  if (ftin && (ftin[2] === undefined || +ftin[2] < 12)) { inches = +ftin[1] * 12 + (ftin[2] ? +ftin[2] : 0); rest = t.replace(ftin[0], ' '); }
  else { const m = t.match(/\b(5\d|6\d|7[0-9]|4[8-9])\s*(?:"|in\b|inch(?:es)?)/); if (m) { inches = +m[1]; rest = t.replace(m[0], ' '); } }
  if (!inches) return null;
  const w = rest.match(/\b(\d{2,3})\s*(?:lbs?|pounds?)\b/) ?? rest.match(/\b(\d{3})\b/);
  if (!w || +w[1] < 70 || +w[1] > 600) return null;
  const after = rest.replace(w[0], ' ');
  const age = after.match(/\b(?:age\s*)?(\d{2})\s*(?:y(?:ea)?rs?(?:\s*old)?|yo)?\b/);
  const sex = /\b(female|woman|lady|she|her|f)\b/.test(after) ? 'female' : /\b(male|man|guy|he|him|m)\b/.test(after) ? 'male' : undefined;
  return { inches, lbs: +w[1], ...(age && +age[1] >= 16 && +age[1] <= 90 ? { age: +age[1] } : {}), ...(sex ? { sex } : {}) };
}
export const buildText = (b: Build) => `${Math.floor(b.inches / 12)}'${b.inches % 12}" (${b.inches} inches), ${b.lbs} lb${b.sex ? `, ${b.sex}` : ''}${b.age ? `, age ${b.age}` : ''}`;

/** The passages as numbered text for Claude. */
/** What each kind of source is, shown with every passage so Claude knows which one rules on underwriting. */
export const FROM_LABEL: Record<string, string> = { d: 'ARCbot underwriting library', g: 'Dispatch ruling', w: "50 Mil God's Way training", f: 'Simon Arias training', u: 'workshop', t: 'Dispatch / our team' };
export const passagesText = (cs: ArcChunk[], from = 1) => cs.map((c, i) => `[${i + from}] Source: ${c.title}${c.from && FROM_LABEL[c.from] ? ` (${FROM_LABEL[c.from]})` : ''}\n${c.text}`).join('\n\n');

/** The core underwriting sheets (George, 2026-12-14): the auto decline sheets, the automatic trial lists and trial
 *  medications. Short (about 18,000 tokens), and nearly every trial or decline answer comes from them, so every
 *  underwriting question gets them whole, ahead of the search (kept in Claude's cache for an hour). */
export const CORE_SHEET = /auto(matic)?\s*trial|declin|trial medications/i;
/** Sales questions: everything George taught Spotter (Add to Spotter, the team's rebuttals) goes in, best matches first. */
export function taughtChunks(ix: ArcIndex, q: string, maxChars = 24_000): ArcChunk[] {
  const all = ix.chunks.filter(c => c.from === 't');
  const ranked = retrieve({ ...ix, vecs: undefined }, q, 400, 1e9).filter(c => c.from === 't');
  const order = [...ranked, ...all.filter(c => !ranked.includes(c))];
  let room = maxChars;
  return order.filter(c => (room -= c.text.length) >= 0);
}

export function coreChunks(ix: ArcIndex): ArcChunk[] {
  let room = 90_000;
  return ix.chunks.filter(c => CORE_SHEET.test(c.title) && !/^(Simon Arias|Transcript)/i.test(c.title) && (!c.from || c.from === 'd' || c.from === 'g')).filter(c => (room -= c.text.length) >= 0);
}

/** The passage numbers an answer cites, in order of first use. */
export function citedIn(answer: string, n: number): number[] {
  const out: number[] = [];
  for (const m of answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) for (const x of m[1].split(',').map(s => parseInt(s, 10))) if (x >= 1 && x <= n && !out.includes(x)) out.push(x);
  return out;
}
