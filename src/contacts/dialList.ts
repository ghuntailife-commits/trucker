// Custom dialing lists (George, 2026-12-10): "Texas callbacks 3+, then some no-shows from Florida, then some
// fresh ones from Tennessee". A recipe is groups in order; each group picks a kind of contact, states, a dial
// range and how many. Today switches to the built list until the agent ends it.
import type { Contact, LogEvent } from '../rules/types';
import { inAgentContacts } from '../library/resting';
import { tagKind } from '../rules/tags';
import { isHeld } from '../rules/hold';
import { ageOf } from './age';
import { zoneFor } from './zones';

export type PickKind = 'fresh' | 'worked' | 'callback' | 'noshow' | 'follow' | 'lost' | 'notint' | 'hard' | 'any';
export const PICKS: [PickKind, string][] = [['fresh', 'Fresh (never dialed)'], ['worked', 'Dialed, not reached yet'], ['callback', 'Callbacks'],
  ['noshow', 'No-shows'], ['follow', 'Follow-ups'], ['lost', 'Lost deals'], ['notint', 'Not interested'], ['hard', 'Hardcards'], ['any', 'Anyone']];

export interface Group {
  pick: PickKind;
  /** Two-letter states; empty = any state. */
  states: string[];
  minDials?: number | null;
  maxDials?: number | null;
  /** How many to take from this group; empty = all that match. */
  take?: number | null;
  /** Age range, from the birthday or age in their notes (George, 2026-12-17: "all under the age of 50", "all seniors").
   *  Contacts with no age on file are left out when either is set. */
  ageMin?: number | null;
  ageMax?: number | null;
  /** Words the company or job must have, any of them: "UPS", "FedEx, USPS" (George, 2026-12-17: "all ups"). */
  words?: string;
  /** Only contacts in this time zone (George, 2026-12-17); empty = any zone. Older lists; zones wins. */
  zone?: string;
  // ---- every qualifier can take several values (George, 2026-12-17: "make the qualifying info entirely customizable") ----
  /** Several kinds at once (callbacks + no-shows); when set, pick is ignored. */
  picks?: PickKind[];
  /** Several time zones at once. */
  zones?: string[];
  /** Words the company or job must NOT have. */
  notWords?: string;
  /** Words their notes must have, any of them. */
  noteWords?: string;
  /** Cities, any of them. */
  cities?: string;
  /** Area codes of the main or backup number, any of them: "615, 901". */
  areaCodes?: string;
  /** Days since last dialed (never dialed counts as no limit on max, and fails a min). */
  lastMin?: number | null;
  lastMax?: number | null;
  /** Their lists by name (state lists, Hardcards), any of them. */
  lists?: string[];
  /** Qualifier tags from the call screen (Married, Kids, Union…), all of them. */
  quals?: string[];
  /** Only truckers (every list but Hardcards) or only Hardcards. */
  deck?: 'truckers' | 'hardcards' | '';
}
export interface Recipe { name: string; groups: Group[]; /** Dispatch's own ready-made list (not saved, can't be deleted) */ builtIn?: boolean; /** inside each group, contacts at a good hour for them right now go first */ bestFirst?: boolean }
export interface ListCtx { now: number; lost: Set<string>; /** contact id -> true when now is a good hour to call them */ goodNow?: (c: Contact) => boolean }

/** Contacts a dialing list never takes: no number, paused or resting, booked, sold, do not call, bad, given away. */
export function dialable(c: Contact, now: number): boolean {
  if (!inAgentContacts(c, now) || !(c.phone || c.backup) || isHeld(c, now)) return false;
  const k = tagKind(c.tag);
  return !['scheduled', 'sold', 'dnc', 'bad', 'given', 'calledInto'].includes(k);
}

export function groupMatches(g: Group, c: Contact, ctx: ListCtx): boolean {
  if (!dialable(c, ctx.now)) return false;
  if (g.states.length && !g.states.includes((c.state || '').toUpperCase())) return false;
  const zones = g.zones?.length ? g.zones : g.zone ? [g.zone] : [];
  if (zones.length && !zones.includes(c.zone && c.zone !== '?' ? c.zone : zoneFor(c).zone)) return false;
  if (g.lists?.length && !g.lists.includes(c.list)) return false;
  if (g.notWords?.trim() && wordsMatch(g.notWords, `${c.company ?? ''} ${c.job ?? ''}`)) return false;
  if (g.noteWords?.trim() && !wordsMatch(g.noteWords, c.notes ?? '')) return false;
  if (g.cities?.trim() && !g.cities.split(/[,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean).includes((c.city || '').trim().toLowerCase())) return false;
  if (g.areaCodes?.trim()) {
    const want = g.areaCodes.split(/\D+/).filter(x => x.length === 3);
    const ac = [c.phone, c.backup].map(p => (p || '').replace(/\D/g, '').slice(-10).slice(0, 3));
    if (want.length && !ac.some(a => want.includes(a))) return false;
  }
  if (g.lastMin != null || g.lastMax != null) {
    const days = c.lastDialed ? (ctx.now - c.lastDialed) / 86_400_000 : null;
    if (g.lastMin != null && (days == null || days < g.lastMin)) return false;
    if (g.lastMax != null && days != null && days > g.lastMax) return false;
  }
  if (g.quals?.length && !g.quals.every(q => (c.quals ?? []).includes(q))) return false;
  if (g.minDials != null && c.dials < g.minDials) return false;
  if (g.maxDials != null && c.dials > g.maxDials) return false;
  const k = tagKind(c.tag), lost = ctx.lost.has(c.id), hc = c.list === 'Hardcards';
  if (g.deck === 'truckers' && hc) return false;
  if (g.deck === 'hardcards' && !hc) return false;
  if (g.ageMin != null || g.ageMax != null) {
    const a = ageOf(c.notes, ctx.now)?.years;
    if (a == null || (g.ageMin != null && a < g.ageMin) || (g.ageMax != null && a > g.ageMax)) return false;
  }
  if (g.words?.trim() && !wordsMatch(g.words, `${c.company ?? ''} ${c.job ?? ''}`)) return false;
  const picks = g.picks?.length ? g.picks : [g.pick];
  return picks.some(p => pickMatches(p, c, k, lost, hc));
}

function pickMatches(p: PickKind, c: Contact, k: ReturnType<typeof tagKind>, lost: boolean, hc: boolean): boolean {
  switch (p) {
    case 'any': return true;
    case 'hard': return hc;
    case 'fresh': return !hc && k === 'none' && !c.dials;
    case 'worked': return !hc && (k === 'none' || k === 'other' || c.returnOutcome === 'hungup') && c.dials > 0;
    case 'callback': return k === 'callback';
    case 'noshow': return k === 'noshow';
    case 'follow': return k === 'presented' && !lost;
    case 'lost': return lost;
    case 'notint': return k === 'notInterested' && c.returnOutcome !== 'hungup';
  }
}

/** "UPS, FedEx": any of the words, as whole words, in the text (UPS matches "UPS Freight", not "groups"). */
export function wordsMatch(words: string, text: string): boolean {
  const ws = words.split(/[,;]+/).map(w => w.trim()).filter(Boolean);
  return ws.some(w => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(text));
}

/** Order inside a group: callbacks by their time, the rest least recently dialed first. */
function order(g: Group, a: Contact, b: Contact): number {
  if ((g.picks?.length ? g.picks.length === 1 && g.picks[0] : g.pick) === 'callback') return (a.callAt ?? Infinity) - (b.callAt ?? Infinity);
  return (a.lastDialed ?? 0) - (b.lastDialed ?? 0) || a.seq - b.seq;
}

export function buildList(r: Recipe, contacts: Contact[], ctx: ListCtx): { ids: string[]; per: { match: number; took: number }[] } {
  const seen = new Set<string>(), ids: string[] = [], per: { match: number; took: number }[] = [];
  for (const g of r.groups) {
    const hits = contacts.filter(c => !seen.has(c.id) && groupMatches(g, c, ctx)).sort((a, b) => {
      if (r.bestFirst && ctx.goodNow) { const x = +ctx.goodNow(b) - +ctx.goodNow(a); if (x) return x; }
      return order(g, a, b);
    });
    const take = g.take != null && g.take > 0 ? hits.slice(0, g.take) : hits;
    for (const c of take) { seen.add(c.id); ids.push(c.id); }
    per.push({ match: hits.length, took: take.length });
  }
  return { ids, per };
}

/** A short name for a recipe: "TX callbacks 3+ · FL no-shows · TN fresh". */
export function recipeName(r: Recipe): string {
  const short: Record<PickKind, string> = { fresh: 'fresh', worked: 'worked', callback: 'callbacks', noshow: 'no-shows', follow: 'follow-ups', lost: 'lost deals',
    notint: 'not interested', hard: 'Hardcards', any: 'anyone' };
  return r.groups.map(g => [g.states.join('/'), !g.states.length ? (g.zones?.length ? g.zones : g.zone ? [g.zone] : []).join('/') : '', g.words?.trim() || '', g.deck === 'hardcards' && g.pick !== 'hard' ? 'Hardcard' : '',
    (g.picks?.length ? g.picks : [g.pick]).map(p => short[p]).join(' + '),
    g.ageMin != null && g.ageMax != null ? `age ${g.ageMin}-${g.ageMax}` : g.ageMin != null ? `${g.ageMin}+` : g.ageMax != null ? `under ${g.ageMax + 1}` : '', g.minDials != null && g.maxDials == null ? `${g.minDials}+` : g.minDials != null || g.maxDials != null ? `${g.minDials ?? 0}-${g.maxDials ?? ''}` : '']
    .filter(Boolean).join(' ')).join(' · ') || 'Dialing list';
}

// ---- Best time to call (George, 2026-12-10) ----

const ZONE_TZ: Record<string, string> = { ET: 'America/New_York', CT: 'America/Chicago', MT: 'America/Denver', PT: 'America/Los_Angeles', AKT: 'America/Anchorage', HT: 'Pacific/Honolulu' };
const FMT = new Map<string, Intl.DateTimeFormat>();
const hourIn = (t: number, zone: string) => {
  const tz = ZONE_TZ[zone]; if (!tz) return null;
  let f = FMT.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }); FMT.set(tz, f); }
  return Number(f.format(t)) % 24;
};
/** The time zones a dialing list can pick, as shown. */
export const LIST_ZONES: [string, string][] = [['ET', 'Eastern'], ['CT', 'Central'], ['MT', 'Mountain'], ['PT', 'Pacific'], ['AKT', 'Alaska'], ['HT', 'Hawaii']];

export const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export interface HourRate { hour: number; dials: number; reached: number }
/** Pick-up rate by the contact's own local hour, from the agent's log (dials vs. real people reached). */
export function pickupByLocalHour(log: LogEvent[], zoneOf: (id: string) => string | undefined): HourRate[] {
  const m = new Map<number, HourRate>();
  for (const e of log) {
    if (e.kind !== 'Dial' && !(e.kind === 'Tag' && e.reach)) continue;
    const z = zoneOf(e.contactId); if (!z) continue;
    const h = hourIn(e.at, z); if (h == null) continue;
    const r = m.get(h) ?? { hour: h, dials: 0, reached: 0 }; m.set(h, r);
    if (e.kind === 'Dial') r.dials += e.count || 1; else r.reached++;
  }
  return [...m.values()].sort((a, b) => a.hour - b.hour);
}

/** The last time each contact picked up (a real person reached). */
export function lastReached(log: LogEvent[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of log) if (e.kind === 'Tag' && e.reach && e.at > (m.get(e.contactId) ?? 0)) m.set(e.contactId, e.at);
  return m;
}

export interface BestTime { hour: number; label: string; why: string; own: boolean }
/** When to call this contact: the hour they picked up before, else the agent's best pick-up hour (20+ dials). */
export function bestTime(c: Contact, reachedAt: number | undefined, rates: HourRate[]): BestTime | null {
  const z = c.zone || '';
  const h0 = reachedAt ? hourIn(reachedAt, z) : null;
  if (h0 != null) return { hour: h0, own: true, label: `around ${hourLabel(h0)} their time`, why: 'they picked up then before' };
  let best: HourRate | null = null;
  for (const r of rates) if (r.hour >= 8 && r.hour <= 20 && r.dials >= 20 && (!best || r.reached / r.dials > best.reached / best.dials)) best = r;
  if (!best || !z || !ZONE_TZ[z]) return null;
  return { hour: best.hour, own: false, label: `${hourLabel(best.hour)}–${hourLabel(best.hour + 1)} their time`, why: `your best pick-up hour (${Math.round((best.reached / best.dials) * 100)}% reached)` };
}

/** True when it's within an hour of the contact's best time, in their zone. */
export function goodNow(c: Contact, b: BestTime | null, now: number): boolean {
  if (!b) return false;
  const h = hourIn(now, c.zone || ''); return h != null && Math.abs(h - b.hour) <= 1;
}

/** Dispatch's own lists, ready to dial from Today (George, 2026-12-17). Only the ones with someone in them show. */
export const BUILT_IN: Recipe[] = ([
  ['Callbacks', [{ pick: 'callback' }]],
  ['No-shows to win back', [{ pick: 'noshow' }]],
  ['Follow-ups', [{ pick: 'follow' }]],
  ['Fresh, never dialed', [{ pick: 'fresh' }]],
  ['Dialed, not reached yet', [{ pick: 'worked', minDials: 1 }]],
  ['Lost deals', [{ pick: 'lost' }]],
  ['Seniors (65+)', [{ pick: 'any', ageMin: 65 }]],
  ['Under 50', [{ pick: 'any', ageMax: 49 }]],
  ['Hardcards', [{ pick: 'hard' }]],
] as [string, Partial<Group>[]][]).map(([name, gs]) => ({ name, builtIn: true, bestFirst: true, groups: gs.map(g => ({ pick: 'any' as PickKind, states: [], ...g })) }));
