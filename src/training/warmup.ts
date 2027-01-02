// The daily 10-minute warm-up (George, 2027-01-01): one script, one objection, one call, before dialing.
// The same three all day for one agent, new ones tomorrow.
import type { Playbook } from '../quo/playbook';
import { CALL_TYPES, MOODS } from './calls';
import { deck, type Card, type Loss } from './sprint';

/** Used only until George adds his own on Training > Team, or the Playbook has heard enough real ones. */
export const SAMPLE_OPENER = 'Hi, this is ___ with Globe Life’s American Income Division. You sent back a card about your union benefits, and I’m the one who goes over it with you. It takes about twenty minutes on video. Is tonight better, or tomorrow evening?';
export interface Opener { line: string; from: 'George' | 'Your team’s calls' | 'Sample'; note: string }

const daySeed = (day: string, agent: string) => [...`${day}|${agent}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
/** George's own lines take turns. Else the opener that has worked best on at least five real calls. Else the sample. */
export function openerFor(mine: string[], pb: Pick<Playbook, 'openers'> | null, seed: number): Opener {
  if (mine.length) return { line: mine[seed % mine.length], from: 'George', note: '' };
  const best = (pb?.openers ?? []).filter(o => o.tried >= 5 && o.good > 0).sort((a, b) => b.good / b.tried - a.good / a.tried)[0];
  if (best) return { line: best.line, from: 'Your team’s calls', note: `Worked on ${best.good} of ${best.tried} real calls.` };
  return { line: SAMPLE_OPENER, from: 'Sample', note: 'Sample wording.' };
}
export interface Warmup { opener: Opener; card: Card; typeId: string; moodId: string; seed: number }
export function warmupFor(day: string, agent: string, mine: string[], pb: Pick<Playbook, 'openers'> | null, lost: Loss[]): Warmup {
  const seed = daySeed(day, agent), worst = lost.slice(0, 3);
  // one of the agent's three worst, in turn; otherwise a common one
  const cards = deck(worst.length ? [worst[seed % worst.length]] : [], seed, 1);
  return { opener: openerFor(mine, pb, seed), card: cards[0], typeId: CALL_TYPES[seed % CALL_TYPES.length].id, moodId: MOODS[1 + (Math.floor(seed / 5) % (MOODS.length - 1))].id, seed };
}
