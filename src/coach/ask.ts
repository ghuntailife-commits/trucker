// Ask your calls (George, 2026-12-02): "the agent can simply type in Adrean's doctor? or what medications is Adrean
// taking? and it will tell. Not searching for exact wording." Dispatch finds the contact named in the question, reads
// every presentation and call transcript for them, and Claude answers in plain words with the quote it came from.
// The pure parts (is it a question, which contact, what Claude is told) live here and are tested in test/coachAsk.test.ts.
import type { Contact } from '../rules/types';
import { digits10 } from '../contacts/phones';
import { isOrdinaryWord, namesInQuestion } from './intent';
import { forPatterns, isForeign, plainLow, unaccent } from './letters';

/** True when the search box holds a question rather than words to find. */
export function isQuestion(q: string): boolean {
  const t = forPatterns(q).trim().toLowerCase();
  if (t.length < 6) return false;
  if (t.endsWith('?')) return true;
  return /^(who|what|whats|what's|when|where|why|how|which|did|does|do|is|was|were|has|had|have|can|could|tell me|show me|list|find out)\b/.test(t);
}

/** A name or word to compare: no accents, so "Jose" finds José and "José" finds Jose. Other alphabets keep their letters. */
const lowWord = (w: string) => plainLow(w).replace(/[^\p{L}\p{M}-]/gu, '');
const longEnough = (w: string) => w.length >= 2 || /[^\x00-\x7F]/.test(w);
const SPLIT = /[\s,.;:!?()"“”„«»¿¡]+/;
/** The word without its possessive ending. */
const noPoss = (w: string) => unaccent(w).replace(/'s$/i, '');
/** The question's words, each also without a possessive ending ("Adrean's", "Adreans" → "adrean"). */
export function questionWords(q: string): Set<string> {
  const out = new Set<string>();
  for (const raw of q.split(SPLIT)) {
    const w = lowWord(noPoss(raw));
    if (!longEnough(w)) continue;
    out.add(w);
    if (w.length > 3 && w.endsWith('s')) out.add(w.slice(0, -1));
  }
  return out;
}

// everyday words that are also first or last names; they only count when typed with a capital letter
const COMMON = new Set(['will', 'may', 'june', 'april', 'mark', 'bill', 'pat', 'rich', 'grant', 'hope', 'joy', 'faith', 'art', 'sue', 'dean', 'chase',
  'young', 'brown', 'white', 'green', 'black', 'long', 'king', 'price', 'rose', 'case', 'love', 'say', 'said', 'doctor', 'kids', 'son', 'wife', 'man']);

export interface AskPick { contact: Contact; agentId: string; score: number }

/** The contacts the question is about: first name (2), last name (2), or both (5). Best first. */
export function contactsInQuestion(q: string, contacts: { contact: Contact; agentId: string }[]): AskPick[] {
  const ws = questionWords(q);
  const caps = new Set<string>();
  // all capitals says nothing about which words are names
  const typed = q.split(SPLIT), foreign = new Set(typed.filter(isForeign).map(w => lowWord(noPoss(w))));
  if (/\p{Ll}/u.test(q)) for (const raw of typed) if (/^\p{Lu}/u.test(raw)) { const w = lowWord(noPoss(raw)); caps.add(w); if (w.endsWith('s')) caps.add(w.slice(0, -1)); }
  const placed = new Set(namesInQuestion(q));   // "what is will's premium?", "did mark say…": a name by where it stands
  // a name of two parts, typed with a space or a hyphen whichever way it is saved: Ana-María, Ana María, Mary Ann
  const said = ` ${typed.map(w => lowWord(noPoss(w)).replace(/-/g, ' ')).filter(Boolean).join(' ')} `;
  const has = (name: string) => {
    const parts = name.split(/[\s-]+/).map(lowWord).filter(Boolean);
    if (parts.length > 1 && said.includes(` ${parts.join(' ')} `)) return true; 
    const n = lowWord(name);
    if (!longEnough(n) || !ws.has(n)) return false;
    if (foreign.has(n) || placed.has(n)) return true;
    // Thế, Mỹ and Đỗ are names, but "the", "my" and "do" are in every question
    if (isForeign(name) && isOrdinaryWord(n)) return false;
    return !COMMON.has(n) || caps.has(n);
  };
  const out: AskPick[] = [];
  for (const x of contacts) {
    const f = has(x.contact.first), l = has(x.contact.last);
    if (f || l) out.push({ ...x, score: f && l ? 5 : 2 });
  }
  const best = out.reduce((m, p) => Math.max(m, p.score), 0);
  return out.filter(p => p.score === best).sort((a, b) => (b.contact.lastDialed ?? 0) - (a.contact.lastDialed ?? 0));
}

/** One person can be on a list twice (two rows, same number); those count as one. */
export function distinctPeople(picks: AskPick[]): AskPick[] {
  const seen = new Set<string>();
  return picks.filter(p => { const k = digits10(p.contact.phone) || p.contact.id; if (seen.has(k)) return false; seen.add(k); return true; });
}

export interface AskSource { kind: 'pres' | 'call' | 'notes'; at: number; label: string; text: string; doc?: string }

/** The sources as numbered blocks for Claude, newest first, cut to fit (about 80,000 tokens in all). */
export function sourcesForClaude(src: AskSource[], budget = 320_000): string {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });
  const per = Math.max(20_000, Math.floor(budget / Math.max(1, src.length)));
  let left = budget;
  return src.map((s, i) => {
    const t = s.text.slice(0, Math.min(per * 2, left));
    left = Math.max(0, left - t.length);
    return `<source n="${i + 1}" kind="${s.kind === 'pres' ? 'presentation' : s.kind === 'call' ? 'phone call' : 'contact notes'}" date="${s.at ? fmt.format(s.at) : ''}" title="${s.label.replace(/"/g, "'")}">\n${t}\n</source>`;
  }).join('\n\n');
}

export const ASK_SYSTEM = `You answer an insurance agent's question about one of their contacts (a trucker or transport worker), using only the transcripts and notes given: Globe Life presentations over Google Meet, phone calls, and the contact's notes.
- Answer in one to three plain sentences, like a helpful teammate. Put the direct answer first (a name, a yes or no, a date, a list of medications).
- Health details (doctors, medications, diagnoses, yes or no to health questions) usually come up on the Health questions slide near the end of a presentation. Read carefully: "no" to a condition matters as much as "yes".
- Policy details (coverage or face amounts, which plans and riders, the monthly premium, the draft or payment date, the bank, beneficiaries, who else is covered) usually come up near the end, when the agent goes over the options, fills in the application and confirms the draft. If more than one amount was discussed, say which one the client picked and which were only offered.
- Agents ask this to fill in questionnaires and follow-up emails, so give exact names, numbers and dates as said, and say when something was only partly said (for example a doctor's last name only).
- Meet transcripts can garble names and drug names. If a word looks like a misheard drug or name, give the likely spelling and say it may be misheard.
- Never guess. If the sources do not say, answer that it was not mentioned and say what was asked instead, if anything close was.
- Quote the exact words that back the answer (short, under 30 words each, up to 3 quotes), with the source number they came from.
Always answer by calling the answer tool exactly once.`;

export const ASK_TOOL = {
  name: 'answer',
  description: 'Give the answer to the agent.',
  input_schema: {
    type: 'object' as const,
    properties: {
      answer: { type: 'string', description: 'The plain answer, 1 to 3 sentences, direct answer first.' },
      found: { type: 'boolean', description: 'false when the sources do not say.' },
      quotes: { type: 'array', items: { type: 'object', properties: {
        source: { type: 'integer', description: 'The source n the quote is from.' },
        quote: { type: 'string', description: 'The exact words said, under 30 words.' },
        who: { type: 'string', description: 'Who said it: Agent, Client, or a name.' } }, required: ['source', 'quote'] } },
    },
    required: ['answer', 'found', 'quotes'],
  },
};

export interface AskQuote { source: number; quote: string; who?: string }
export interface AskAnswer { answer: string; found: boolean; quotes: AskQuote[] }

/** Claude's tool answer, checked. */
export function readAnswer(x: unknown): AskAnswer | null {
  const o = (x ?? {}) as Partial<AskAnswer>;
  if (typeof o.answer !== 'string' || !o.answer.trim()) return null;
  const quotes = (Array.isArray(o.quotes) ? o.quotes : []).filter(q => q && typeof q.quote === 'string' && Number.isFinite(Number(q.source)))
    .slice(0, 3).map(q => ({ source: Number(q.source), quote: String(q.quote).slice(0, 400), who: q.who ? String(q.who).slice(0, 40) : undefined }));
  return { answer: o.answer.trim().slice(0, 1500), found: o.found !== false, quotes };
}
