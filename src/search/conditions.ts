// Plain-English filters in the search box (George, 2026-12-18: "I could type contacts under 30 and it pulls them up").
// "under 30", "seniors", "40s", "callbacks in central", "5+ dials", "not called in 30 days", "area code 615",
// "no-shows texas" ... Each phrase it understands becomes a condition; the words left over still go through the
// normal smart search (names, company, state, notes). Pure, tested in test/conditions.test.ts.
import { ageOf } from '../contacts/age';
import { tagKind } from '../rules/tags';
import { zoneFor } from '../contacts/zones';
import { smartSearch, contactFields, type SearchResult } from './smart';

export interface CondContact {
  tag?: string; dials?: number; notes?: string; zone?: string; phone?: string; backup?: string; lastDialed?: number | null;
  list?: string; email?: string; first?: string; last?: string; company?: string; job?: string; city?: string; state?: string; givenTo?: string;
}

type Test = (c: CondContact, now: number) => boolean;
export interface Cond { label: string; test: Test; age?: boolean }

const DAY = 86_400_000;
const ZONES: Record<string, [string, string]> = { eastern: ['ET', 'Eastern'], central: ['CT', 'Central'], mountain: ['MT', 'Mountain'],
  pacific: ['PT', 'Pacific'], alaska: ['AKT', 'Alaska'], hawaii: ['HT', 'Hawaii'] };
const KINDS: [RegExp, string, (k: string, c: CondContact) => boolean][] = [
  [/\bcall ?backs?\b/, 'Callbacks', k => k === 'callback'],
  [/\bno[- ]?shows?\b/, 'No-shows', k => k === 'noshow'],
  [/\bfollow[- ]?ups?\b|\bpresented\b/, 'Follow-ups', k => k === 'presented'],
  [/\bsold\b|\bsales\b|\bclients\b/, 'Sold', k => k === 'sold'],
  [/\bscheduled\b|\bbooked\b|\bappointments?\b/, 'Booked', k => k === 'scheduled'],
  [/\bnot interested\b|\bhung up\b/, 'Not interested', k => k === 'notInterested'],
  [/\bdo not call\b|\bdnc\b/, 'Do not call', k => k === 'dnc'],
  [/\bbad numbers?\b/, 'Bad number', k => k === 'bad'],
  [/\bfresh\b|\bnever (?:called|dialed)\b|\buntouched\b/, 'Fresh', (k, c) => k === 'none' && !c.dials],
  [/\bhard ?cards?\b/, 'Hardcards', (_k, c) => c.list === 'Hardcards'],
  [/\bpos\b|\bpolicy ?holders?\b/, 'POS', (_k, c) => c.list === 'POS'],
  [/\btruckers?\b/, 'Truckers', (_k, c) => c.list !== 'Hardcards' && c.list !== 'POS'],
];
const FILLER = new Set(['contacts', 'contact', 'people', 'person', 'everyone', 'everybody', 'all', 'show', 'me', 'find', 'list', 'my', 'leads', 'lead',
  'with', 'who', 'are', 'is', 'that', 'the', 'of', 'and', 'in', 'their', 'them', 'years', 'year', 'yrs', 'old', 'age', 'aged', 'ages', 'time', 'zone',
  'zones', 'from', 'a', 'an', 'than', 'or', 'plus']);

/** The saved time zone, or worked out from the city, state and area code when it's blank. */
const zoneOf = (c: CondContact) => (c.zone && c.zone !== '?' ? c.zone : zoneFor({ city: c.city ?? '', state: c.state ?? '', phone: c.phone ?? '', backup: c.backup ?? '' }).zone);
const yearsOf = (c: CondContact, now: number) => ageOf(c.notes, now)?.years ?? null;

/** Finds the phrases it understands. rest = what's left for the normal search. */
export function parseConditions(q: string): { conds: Cond[]; rest: string } {
  let t = ` ${q.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ')} `;
  const conds: Cond[] = [];
  const take = (re: RegExp, f: (m: RegExpMatchArray) => Cond | null) => {
    for (;;) { const m = t.match(re); if (!m) return; const c = f(m); if (!c) return; conds.push(c); t = t.replace(m[0], ' '); }
  };
  // dials first, so "under 3 dials" isn't read as an age
  take(/\b(?:no|zero|0) dials?\b/, () => ({ label: 'No dials yet', test: c => !c.dials }));
  take(/\b(?:more than|over|above) (\d{1,3}) dials?\b/, m => { const n = +m[1]; return { label: `More than ${n} dials`, test: c => (c.dials ?? 0) > n }; });
  take(/\b(?:at least )?(\d{1,3}) ?(?:\+|or more|and up) dials?\b|\bat least (\d{1,3}) dials?\b/, m => { const n = +(m[1] ?? m[2]); return { label: `${n}+ dials`, test: c => (c.dials ?? 0) >= n }; });
  take(/\b(?:under|less than|fewer than|below) (\d{1,3}) dials?\b/, m => { const n = +m[1]; return { label: `Under ${n} dials`, test: c => (c.dials ?? 0) < n }; });
  take(/\b(\d{1,3}) dials?\b/, m => { const n = +m[1]; return { label: `${n} dials`, test: c => (c.dials ?? 0) === n }; });
  // last called
  take(/\bnot (?:called|dialed|contacted) (?:in|for) (?:the last )?(\d{1,3}) (days?|weeks?|months?)\b/, m => {
    const d = +m[1] * (m[2].startsWith('week') ? 7 : m[2].startsWith('month') ? 30 : 1);
    return { label: `Not called in ${m[1]} ${m[2]}`, test: (c, now) => !c.lastDialed || now - c.lastDialed > d * DAY };
  });
  take(/\b(?:called|dialed) (?:in the last|within) (\d{1,3}) (days?|weeks?)\b/, m => {
    const d = +m[1] * (m[2].startsWith('week') ? 7 : 1);
    return { label: `Called in the last ${m[1]} ${m[2]}`, test: (c, now) => !!c.lastDialed && now - c.lastDialed <= d * DAY };
  });
  take(/\b(?:called|dialed) today\b/, () => ({ label: 'Called today', test: (c, now) => !!c.lastDialed && now - c.lastDialed < DAY && new Date(c.lastDialed).toDateString() === new Date(now).toDateString() }));
  take(/\b(?:called|dialed) this week\b/, () => ({ label: 'Called in the last 7 days', test: (c, now) => !!c.lastDialed && now - c.lastDialed <= 7 * DAY }));
  // area codes
  take(/\barea codes? (\d{3})\b/, m => ({ label: `Area code ${m[1]}`, test: c => [c.phone, c.backup].some(p => (p ?? '').replace(/\D/g, '').slice(-10).startsWith(m[1])) }));
  // ages
  take(/\b(?:between )?(?:ages? )?(\d{2}) ?(?:-|to|and) ?(\d{2})(?: years?(?: old)?)?\b/, m => {
    const a = +m[1], b = +m[2]; if (!(a >= 18 && b > a && b <= 110)) return null;
    return { age: true, label: `Age ${a}–${b}`, test: (c, now) => { const y = yearsOf(c, now); return y != null && y >= a && y <= b; } };
  });
  take(/\b(?:under|younger than|below|less than) (?:age )?(\d{2})\b/, m => { const n = +m[1]; return { age: true, label: `Under ${n}`, test: (c, now) => { const y = yearsOf(c, now); return y != null && y < n; } }; });
  take(/\b(?:over|older than|above) (?:age )?(\d{2})\b/, m => { const n = +m[1]; return { age: true, label: `Over ${n}`, test: (c, now) => { const y = yearsOf(c, now); return y != null && y > n; } }; });
  take(/\b(\d{2}) ?(?:\+|and up|and older|or older)/, m => { const n = +m[1]; return { age: true, label: `${n}+`, test: (c, now) => { const y = yearsOf(c, now); return y != null && y >= n; } }; });
  take(/\b(?:in (?:their|the) )?([2-9]0)s\b/, m => { const n = +m[1]; return { age: true, label: `In their ${n}s`, test: (c, now) => { const y = yearsOf(c, now); return y != null && y >= n && y < n + 10; } }; });
  take(/\bseniors?\b|\belderly\b|\bretirees?\b/, () => ({ age: true, label: '65+', test: (c, now) => { const y = yearsOf(c, now); return y != null && y >= 65; } }));
  // time zones: several at once ("eastern or central") mean any of them
  const zones: [string, string][] = [];
  take(/\b(eastern|central|mountain|pacific|alaska|hawaii)\b/, m => { zones.push(ZONES[m[1]]); return { label: '', test: () => true }; });
  if (zones.length) conds.push({ label: zones.map(z => z[1]).join(' or '), test: c => { const z = zoneOf(c); return zones.some(x => z === x[0]); } });
  // kinds: several at once mean any of them ("callbacks and no-shows")
  const kinds: [string, (k: string, c: CondContact) => boolean][] = [];
  for (const [re, label, f] of KINDS) take(new RegExp(re.source), () => { kinds.push([label, f]); return { label: '', test: () => true }; });
  if (kinds.length) conds.push({ label: kinds.map(k => k[0]).join(' or '), test: c => { const k = tagKind(c.tag); return kinds.some(([, f]) => f(k, c)); } });
  // numbers and email
  take(/\b(?:no|without an?|missing) (?:phone )?numbers?\b/, () => ({ label: 'No number', test: c => !(c.phone || c.backup) }));
  take(/\b(?:has|have|with) (?:an? )?emails?\b/, () => ({ label: 'Has email', test: c => !!c.email }));
  const rest = t.split(' ').filter(w => w && !FILLER.has(w)).join(' ');
  return { conds: conds.filter(c => c.label), rest };
}

/** The search box: the phrases it understands filter, the rest goes through smartSearch. understood = the labels, for a hint. */
export function searchContacts<T extends CondContact>(rows: readonly T[], q: string, now: number, limit = Infinity): SearchResult<T> & { understood: string[]; ageKnown?: number } {
  const { conds, rest } = parseConditions(q);
  if (!conds.length) return { ...smartSearch(rows, q, contactFields, limit), understood: [] };
  const kept = rows.filter(c => conds.every(k => k.test(c, now)));
  // ages only come from notes, so say how many have one (George, 2026-12-18: "I can't tell if the age search is working")
  const ageKnown = conds.some(c => c.age) ? rows.filter(c => yearsOf(c, now) != null).length : undefined;
  const understood = conds.map(c => c.label);
  if (rest.trim()) return { ...smartSearch(kept, rest, contactFields, limit), understood, ageKnown };
  const hits = limit < kept.length ? kept.slice(0, limit) : [...kept];
  return { hits, total: kept.length, close: false, score: new Map(kept.map(c => [c, 1])), understood, ageKnown };
}
