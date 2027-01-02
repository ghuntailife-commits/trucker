// Objection sprint (George, 2027-01-01): 60 seconds of quick objections, leaning on the ones this agent really loses on.
// Losses come from what Dispatch already reads in their calls and presentations (src/quo/playbook.ts exchanges).
import { OBJECTIONS_LIBRARY, objectionFor, type Objection } from '../coach/objections';

export const SPRINT_SECS = 60;
/** Ones an agent hears on the phone or at the close. The rest stay in Spotter. */
const COMMON = ['spouse', 'think', 'price', 'work', 'union', 'later', 'trust', 'info', 'notneeded', 'bank', 'spot', 'health', 'shop', 'free'];

export interface Heard { objection: string; contactSaid?: string; result?: 'saved' | 'lost' | 'unclear' }
export interface Loss { id: string; label: string; lost: number; heard: number }
/** Which objections end this agent's conversations, most lost first. */
export function losses(heard: Heard[]): Loss[] {
  const by = new Map<string, Loss>();
  for (const h of heard) {
    const o = objectionFor(h.objection, h.contactSaid ?? '');
    if (!o) continue;
    const l = by.get(o.id) ?? { id: o.id, label: o.label, lost: 0, heard: 0 };
    l.heard++; if (h.result === 'lost') l.lost++;
    by.set(o.id, l);
  }
  return [...by.values()].filter(l => l.lost > 0).sort((a, b) => b.lost - a.lost || b.heard - a.heard);
}

/** A seeded shuffle, so a test (and the daily warm-up) gets the same cards every time. */
export function rng(seed: number): () => number {
  let a = (Math.trunc(seed) >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle<T>(list: T[], seed: number): T[] {
  const r = rng(seed), a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export interface Card { id: string; label: string; says: string; yours: boolean }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cardOf = (o: Objection, r: () => number, yours: boolean): Card => ({ id: o.id, label: o.label, says: cap(o.sounds[Math.floor(r() * o.sounds.length)] ?? o.label), yours });
/** The run of cards: the agent's three worst come first and come back again, the common ones fill in between. */
export function deck(lost: Loss[], seed: number, size = 12): Card[] {
  const r = rng(seed), worst = lost.slice(0, 3).map(l => l.id);
  const rest = shuffle(COMMON.filter(id => !worst.includes(id)), seed + 1);
  const order: string[] = [];
  while (order.length < size && (rest.length || worst.length)) {
    const turn = order.length;
    if (worst.length && turn % 2 === 0 && turn / 2 < worst.length * 2) order.push(worst[(turn / 2) % worst.length]);
    else if (rest.length) order.push(rest.shift()!);
    else order.push(worst[turn % worst.length]);
  }
  return order.flatMap(id => { const o = OBJECTIONS_LIBRARY.find(x => x.id === id); return o ? [cardOf(o, r, worst.includes(id))] : []; });
}

export interface Said { id: string; says: string; said: string }
export interface Graded extends Said { score: number; note: string; better: string }
export const objectionById = (id: string) => OBJECTIONS_LIBRARY.find(o => o.id === id);
export function cleanSaid(x: unknown): Said[] {
  return (Array.isArray(x) ? x : []).slice(0, 20).map(s => ({ id: String((s as Said)?.id ?? ''), says: String((s as Said)?.says ?? '').slice(0, 200), said: String((s as Said)?.said ?? '').replace(/\s+/g, ' ').trim().slice(0, 700) }))
    .filter(s => objectionById(s.id));
}
/** The least time worth asking another one with, and how long a card has to be up before silence counts as a miss. */
export const LAST_CARD_SECS = 4, FAIR_SECS = 8;
/** The sprint's score: the average answer. A skipped card counts as 0; one that time ran out on is left out of the list. */
export const sprintScore = (g: { score: number }[]) => (g.length ? Math.round((g.reduce((a, x) => a + x.score, 0) / g.length) * 10) / 10 : 0);
