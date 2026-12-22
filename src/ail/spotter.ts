// The AIL dictionary inside Spotter (George, 2026-12-22): "what does STRC10FN mean?" is answered straight from the
// dictionary, with its source, at no AI cost. Other questions that mention a known code get the dictionary's meaning
// added to what Claude reads, so it explains the code from the source instead of guessing.
import { codesIn, explainCode, lookupCode, PLAN_SOURCE, type DictEntry } from './dictionary';

const ASKS_MEANING = /\b(what(?:'s| is| does| do| are)|meaning|mean|means|stand(?:s)? for|stands for|define|definition|decode|explain|is .* (whole life|term)|type of (insurance|policy|plan|coverage))\b/i;
/** Words that make it a question about a client or underwriting, not a definition: Spotter answers those itself. */
const NOT_JUST_MEANING = /\b(client|qualif|decline|trial|approv|rated|health|medic|diabet|cancer patient|heart|weight|height|sell|pitch|rebut|objection|premium for|how much|quote)\b/i;

export interface DictAnswer { answer: string; sources: { n: number; title: string; text: string; kind: string }[]; next: string[]; codes: string[] }

const pages = (e: DictEntry) => [...new Set(e.sources.map(s => s.page).filter((p): p is number => p != null))].slice(0, 3);
const srcTitle = (e: DictEntry) => (e.kind === 'plan' ? `${PLAN_SOURCE}${pages(e).length ? `, p. ${pages(e).join(', ')}` : ''}` : e.sources.map(s => s.doc).join('; ')).replace(/\bGeorge \(owner\), /g, '').replace(/\bGeorge\b/g, 'Dispatch');

/** Candidate codes typed in the question: capital letters and digits, 2-14 long, not ordinary words. */
function typedCodes(q: string): string[] {
  const out: string[] = [];
  // capitals ("STRC10FN") or any case with a digit in it ("strc10fn"); plain lower-case words are left alone
  for (const m of q.matchAll(/\b[A-Za-z0-9][A-Za-z0-9@&-]{1,13}\b/g)) {
    let w = m[0];
    if (/\d/.test(w)) w = w.toUpperCase();
    // a lower-case word of 5+ letters counts only when it is exactly a listed plan code ("lwlrmn")
    else if (/[a-z]/.test(w) && w.length >= 5 && !/^(whole|level|senior|select|family|child|spouse|cancer|rider|policy|benefit|annual|funeral|single)$/i.test(w) && lookupCode(w.toUpperCase()).match === 'exact' && lookupCode(w.toUpperCase()).entry?.kind === 'plan') w = w.toUpperCase();
    if (!/^[A-Z0-9@&-]+$/.test(w)) continue;
    if (!/[A-Z]/.test(w) || /^(WHAT|DOES|MEAN|THE|AIL|IS|IT|A|AN|OR|POS|ARC|ID|OK|US|ON|IN|OF)$/.test(w)) continue;
    out.push(w);
  }
  return [...new Set(out)];
}

/** A direct dictionary answer, or null when the question needs Spotter's normal search and Claude. */
export function dictionaryAnswer(q: string): DictAnswer | null {
  if (q.length > 160 || !ASKS_MEANING.test(q) || NOT_JUST_MEANING.test(q)) return null;
  const codes = typedCodes(q);
  if (!codes.length || codes.length > 3) return null;
  const lines: string[] = [];
  const sources: DictAnswer['sources'] = [];
  for (const c of codes) {
    const l = lookupCode(c);
    const x = explainCode(c);
    if (!x) continue;
    if (l.entry) {
      const e = l.entry;
      sources.push({ n: sources.length + 1, title: srcTitle(e), kind: 'AIL dictionary', text: e.sources.slice(0, 3).map(s => s.text ?? '').filter(Boolean).join('\n').slice(0, 1200) });
      lines.push(`${c}: ${x.meaning} [${sources.length}]`);
      if (e.notes.length) lines.push(...e.notes.slice(0, 2).map(n => `- ${n.replace(/\bGeorge\b/g, 'Dispatch')}`));
    } else lines.push(`${c}: ${x.meaning}`);
  }
  if (!lines.length) return null;
  const unknown = codes.filter(c => !explainCode(c));
  if (unknown.length && unknown.length === codes.length) return null;
  lines.push('', 'This is what the code means in AIL\'s list. The policy\'s own terms (amounts, dates, riders, cash values) are on the policy itself in Impact.');
  if (unknown.length) lines.push(`Not in the dictionary: ${unknown.join(', ')}.`);
  return { answer: lines.join('\n'), sources, next: [], codes };
}

/** Dictionary lines for codes mentioned anywhere in a question or client write-up, for Claude to read. */
export function dictionaryContext(text: string, max = 12): string {
  const found = codesIn(text).filter(e => e.kind === 'plan' || e.verification !== 'needs_review').slice(0, max);
  if (!found.length) return '';
  return found.map(e => `${e.code}: ${explainCode(e.code)?.meaning ?? ''} (source: ${srcTitle(e)})`).join('\n');
}
