// One search for every search box (George, 2026-12-12: "I should be able to type in just about any query and see
// results for something I'm looking for", e.g. the last 4 digits of a phone in the top bar, or "local" in the library).
// Every word has to be found somewhere: name, phone, company, job, city, state (abbreviation or full name), list, email,
// who it was given to, or the notes. Digits match the phone numbers (any part, last 4 counts most) and any text.
// Best matches first. When nothing matches every word, close matches (a typo, or most of the words) are shown instead.
// Each contact's search text is worked out once and kept until the contact changes. Pure, tested in test/search.test.ts.
import { STATES } from '../contacts/states';

export interface SearchFields {
  first?: string; last?: string; name?: string; phone?: string; backup?: string; company?: string; job?: string;
  city?: string; state?: string; list?: string; email?: string; notes?: string; givenTo?: string; extraPhones?: string[];
  extra?: string; lastDialed?: number | null;
}

interface Indexed { name: string; nameWords: string[]; words: string[]; text: string; notes: string; phones: string[] }

export const normText = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9@.' ]+/g, ' ')
  .replace(/'/g, '').replace(/\s+/g, ' ').trim();
const digitsOf = (s: string) => { const d = (s || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d; };

function build(f: SearchFields): Indexed {
  const name = normText(f.name ?? `${f.first ?? ''} ${f.last ?? ''}`);
  const st = (f.state ?? '').trim().toUpperCase();
  const stName = STATES[st]?.[0] ?? '';
  const other = normText([f.company, f.job, f.city, st, stName, f.list, f.email, f.email?.split('@')[0], f.givenTo, f.extra].filter(Boolean).join(' '));
  const phones = [f.phone, f.backup, ...(f.extraPhones ?? [])].map(p => digitsOf(p ?? '')).filter(p => p.length >= 3);
  return { name, nameWords: name.split(' ').filter(Boolean), words: other.split(' ').filter(Boolean), text: `${name} ${other}`, notes: normText(f.notes ?? ''), phones };
}

const cache = new WeakMap<object, Indexed>();
function indexOf<T extends object>(r: T, get: (r: T) => SearchFields): Indexed {
  let x = cache.get(r);
  if (!x) { x = build(get(r)); cache.set(r, x); }
  return x;
}

export interface Query { words: string[]; phone: string; raw: string }

/** Splits what was typed: a phone number typed any way ("(555) 123-4567", "4567") is one run of digits. */
export function parseQuery(q: string): Query {
  const raw = q.trim();
  const phoneLike = /^[\d\s()+.\-]+$/.test(raw) && raw.replace(/\D/g, '').length >= 3;
  if (phoneLike) return { words: [], phone: digitsOf(raw), raw };
  return { words: normText(raw).split(' ').filter(Boolean), phone: '', raw };
}

/** At most one letter different (typo, missing, extra or two letters swapped). */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length === b.length && a[i] === b[j + 1] && a[i + 1] === b[j]) { i += 2; j += 2; continue; }   // two letters swapped
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

function phoneScore(x: Indexed, d: string): number {
  let best = 0;
  for (const p of x.phones) {
    if (p === d) best = Math.max(best, 60);
    else if (p.endsWith(d)) best = Math.max(best, d.length >= 4 ? 45 : 20);
    else if (p.includes(d)) best = Math.max(best, d.length >= 4 ? 25 : 6);
  }
  return best;
}

/** How well one word matches: 0 = not at all. */
function wordScore(x: Indexed, w: string, fuzzy: boolean): number {
  if (/^\d{3,}$/.test(w)) { const p = phoneScore(x, w); if (p) return p; }
  let s = 0;
  for (const n of x.nameWords) { if (n === w) { s = Math.max(s, 30); break; } if (n.startsWith(w)) s = Math.max(s, 22); }
  if (s >= 30) return s;
  for (const n of x.words) { if (n === w) { s = Math.max(s, 14); break; } if (n.startsWith(w)) s = Math.max(s, 10); }
  if (s) return s;
  if (w.length >= 3 && x.text.includes(w)) return 5;
  if (w.length >= 3 && x.notes.includes(w)) return 2;
  if (fuzzy && w.length >= 4) {
    for (const n of x.nameWords) if (near(n, w) || (n.length > w.length && near(n.slice(0, w.length), w))) return 8;
    for (const n of x.words) if (near(n, w)) return 4;
  }
  return 0;
}

function score(x: Indexed, q: Query, fuzzy: boolean): { s: number; hit: number } {
  if (q.phone) {
    const p = phoneScore(x, q.phone);
    if (p) return { s: p, hit: 1 };
    // a short number can also be in the text ("Local 705")
    return q.phone.length <= 5 && (` ${x.text} `.includes(` ${q.phone}`) || x.notes.includes(q.phone)) ? { s: 4, hit: 1 } : { s: 0, hit: 0 };
  }
  let s = 0, hit = 0;
  for (const w of q.words) { const v = wordScore(x, w, fuzzy); if (v) { s += v; hit++; } }
  if (hit && q.words.length > 1) {
    const all = q.words.join(' ');
    if (x.name === all) s += 40; else if (x.name.startsWith(all)) s += 25;
  } else if (hit && x.name.startsWith(q.words[0])) s += 4;
  return { s, hit };
}

export interface SearchResult<T> { hits: T[]; total: number; close: boolean; score: Map<T, number> }

/**
 * The rows that match, best first (ties: most recently dialed). `limit` caps hits; total counts them all.
 * close = nothing matched every word, so these are near matches.
 */
export function smartSearch<T extends object>(rows: readonly T[], q: string, get: (r: T) => SearchFields, limit = Infinity): SearchResult<T> {
  const query = parseQuery(q);
  const empty = { hits: [], total: 0, close: false, score: new Map<T, number>() };
  if (!query.phone && (query.words.join('').length < 2 || (query.words.length === 1 && /^\d+$/.test(query.words[0])))) return empty;
  const run = (fuzzy: boolean, need: number) => {
    const out: [T, number][] = [];
    for (const r of rows) {
      const { s, hit } = score(indexOf(r, get), query, fuzzy);
      if (hit >= need && s > 0) out.push([r, s + (hit === (query.phone ? 1 : query.words.length) ? 100 : 0)]);
    }
    return out;
  };
  const n = query.phone ? 1 : query.words.length;
  let found = run(false, n), close = false;
  if (!found.length) { found = run(true, n); close = found.length > 0; }
  if (!found.length && n > 2) { found = run(true, Math.ceil(n * 0.6)); close = found.length > 0; }
  const recent = (r: T) => get(r).lastDialed ?? 0;
  found.sort((a, b) => b[1] - a[1] || recent(b[0]) - recent(a[0]));
  return { hits: (limit < found.length ? found.slice(0, limit) : found).map(f => f[0]), total: found.length, close, score: new Map(found) };
}

/** A Dispatch contact (or library contact) for smartSearch. */
export const contactFields = (c: {
  first?: string; last?: string; phone?: string; backup?: string; company?: string; job?: string; city?: string; state?: string; list?: string;
  email?: string; notes?: string; givenTo?: string; lastDialed?: number | null; spouse?: { first?: string; last?: string; phone?: string } | null;
}): SearchFields => ({
  first: c.first, last: c.last, phone: c.phone, backup: c.backup, company: c.company, job: c.job, city: c.city, state: c.state, list: c.list,
  email: c.email, notes: c.notes, givenTo: c.givenTo, lastDialed: c.lastDialed ?? null,
  ...(c.spouse ? { extra: `${c.spouse.first ?? ''} ${c.spouse.last ?? ''}`, extraPhones: c.spouse.phone ? [c.spouse.phone] : [] } : {}),
});
