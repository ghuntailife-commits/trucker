// The coaching knowledge base that keeps growing (George, 2026-12-04): "keep updating and creating cards and learning
// from the transcriptions over time". Three sources feed it:
//   - research cards from studies and well-known sales experts (src/coach/benchmarks.ts, added to by a scheduled
//     research run every few days),
//   - "From our team" cards, written once a week from the team's own presentations: Dispatch counts what sold
//     presentations did differently (spouse there, asked for the sale, minutes, talking share, pace) and Claude turns
//     only those counted numbers into cards,
//   - George's choices: he can hide any card (and bring it back).
// Saved in kv "dispatch-team-knowledge" (everyone reads it). Pure; tested in test/knowledge.test.ts.
import { BENCHMARKS, type Benchmark, type BenchGroup } from './benchmarks';
import type { PresTags } from '../meet/present';

export interface KCard extends Benchmark {
  origin: 'team' | 'research';
  addedAt: number;
  updatedAt: number;
  evidence?: string;     // where the number came from ("Counted from 41 team presentations, Sep 3 – Dec 4")
}
export interface Knowledge {
  updatedAt: number;
  cards: KCard[];         // learned cards (team); research cards live in code
  hidden: string[];       // ids George hid (built-in or learned)
  log: { at: number; text: string }[];
}
export const KNOWLEDGE_KEY = 'dispatch-team-knowledge';
export const emptyKnowledge = (): Knowledge => ({ updatedAt: 0, cards: [], hidden: [], log: [] });
export const LEARN_EVERY = 6.5 * 86_400_000;   // once a week, with the morning Playbook run
const NEW_FOR = 7 * 86_400_000;

export type ShownCard = Benchmark & { origin: 'team' | 'research'; addedAt?: number; evidence?: string; isNew?: boolean };

/** Every card to show and give the coach: the research cards, then the team's own, without the hidden ones. */
export function allCards(k: Knowledge | null | undefined, now: number, withHidden = false): ShownCard[] {
  const hid = new Set(k?.hidden ?? []);
  const research: ShownCard[] = BENCHMARKS.map(b => ({ ...b, origin: 'research' as const, isNew: !!b.added && now - Date.parse(b.added) < NEW_FOR }));
  const team: ShownCard[] = (k?.cards ?? []).map(c => ({ ...c, group: 'team' as BenchGroup, isNew: now - c.addedAt < NEW_FOR }));
  return [...team, ...research].filter(c => withHidden || !hid.has(c.id));
}

/** The cards as a block for the coach's prompts. */
export function knowledgeText(cards: ShownCard[]): string {
  const team = cards.filter(c => c.origin === 'team'), res = cards.filter(c => c.origin === 'research');
  return [`What the research says top sellers do (use these as the yardstick, gently; most come from studies of phone and video sales calls):`,
    ...res.map(b => `- ${b.topic} (${b.number}): ${b.what} Try: ${b.try}`),
    ...(team.length ? ['', `What is working on our own team (counted by Dispatch from the team's presentations; weigh these most):`,
      ...team.map(b => `- ${b.topic} (${b.number}): ${b.what} Try: ${b.try}${b.evidence ? ` (${b.evidence})` : ''}`)] : []),
  ].join('\n');
}

// ---------- counting the team's presentations ----------
export interface PresRow { at: number; agent: string; tags: PresTags; wpm?: number }
interface Split { label: string; withN: number; withSold: number; withoutN: number; withoutSold: number }
interface Mean { label: string; sold: number | null; notSold: number | null; nSold: number; nNot: number }
export interface TeamStats {
  n: number; sold: number; from: number; to: number; agents: number;
  splits: Split[];          // close rate with vs without
  means: Mean[];            // average for sold vs not sold
  whyNot: string[];         // reasons it didn't close (samples)
  objections: [string, number][];
  closeHow: string[];       // how sold presentations asked for the sale (samples)
}
const MIN = 5;   // a group smaller than this is not reported
const avg = (xs: number[]) => xs.length ? Math.round(10 * xs.reduce((a, b) => a + b, 0) / xs.length) / 10 : null;

export function teamStats(rows: PresRow[]): TeamStats {
  const done = rows.filter(r => r.tags?.presOutcome && r.tags.presOutcome !== 'Unclear');
  const isSold = (r: PresRow) => r.tags.presOutcome === 'Sold';
  const sold = done.filter(isSold), not = done.filter(r => !isSold(r));
  const split = (label: string, has: (r: PresRow) => boolean | undefined): Split | null => {
    const known = done.filter(r => has(r) !== undefined);
    const w = known.filter(r => has(r)), wo = known.filter(r => !has(r));
    if (w.length < MIN || wo.length < MIN) return null;
    return { label, withN: w.length, withSold: w.filter(isSold).length, withoutN: wo.length, withoutSold: wo.filter(isSold).length };
  };
  const mean = (label: string, get: (r: PresRow) => number | undefined): Mean | null => {
    const a = sold.map(get).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    const b = not.map(get).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    if (a.length < MIN || b.length < MIN) return null;
    return { label, sold: avg(a), notSold: avg(b), nSold: a.length, nNot: b.length };
  };
  const objections = new Map<string, number>();
  for (const r of done) for (const o of r.tags.objections ?? []) objections.set(o, (objections.get(o) ?? 0) + 1);
  return {
    n: done.length, sold: sold.length, agents: new Set(done.map(r => r.agent)).size,
    from: done.length ? Math.min(...done.map(r => r.at)) : 0, to: done.length ? Math.max(...done.map(r => r.at)) : 0,
    splits: [
      split('Spouse or partner on the presentation', r => r.tags.spouse),
      split('Agent clearly asked for the sale', r => r.tags.closeAsked),
      split('Client did a third or more of the talking', r => r.tags.talkShare == null ? undefined : r.tags.talkShare <= 67),
      split('Presentation ran 45 minutes or more', r => r.tags.minutes == null ? undefined : r.tags.minutes >= 45),
      split('Agent talked at 170 words a minute or slower', r => r.wpm == null ? undefined : r.wpm <= 170),
      split('Agent asked for referrals', r => r.tags.referralsAsked),
    ].filter((x): x is Split => !!x),
    means: [
      mean('Minutes', r => r.tags.minutes),
      mean('Agent share of the talking (%)', r => r.tags.talkShare),
      mean('Agent words a minute', r => r.wpm),
      mean('Overall score (1-10)', r => r.tags.score),
      mean('Monthly premium quoted ($)', r => r.tags.monthly),
      mean('Objections raised', r => r.tags.objections?.length),
    ].filter((x): x is Mean => !!x),
    whyNot: not.flatMap(r => r.tags.whyNot ?? []).slice(-60),
    objections: [...objections.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
    closeHow: sold.map(r => r.tags.closeHow).filter(Boolean).slice(-20),
  };
}

const pct = (a: number, b: number) => b ? `${Math.round(100 * a / b)}%` : '-';
const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

/** The counted numbers as Claude reads them. Every number a card may use is here. */
export function statsText(s: TeamStats): string {
  return [
    `Team presentations with a clear result: ${s.n} (${s.sold} sold, close rate ${pct(s.sold, s.n)}), ${s.agents} agents, ${day(s.from)} to ${day(s.to)}.`,
    'Close rate with vs without:',
    ...s.splits.map(x => `- ${x.label}: with ${x.withSold}/${x.withN} sold (${pct(x.withSold, x.withN)}); without ${x.withoutSold}/${x.withoutN} sold (${pct(x.withoutSold, x.withoutN)})`),
    'Averages, sold vs not sold:',
    ...s.means.map(m => `- ${m.label}: sold ${m.sold} (n=${m.nSold}); not sold ${m.notSold} (n=${m.nNot})`),
    `Most common objections (presentations): ${s.objections.map(([o, n]) => `${o} ${n}`).join(', ') || '(none)'}`,
    `Why it didn't close (samples): ${s.whyNot.join(' / ') || '(none)'}`,
    `How sold presentations asked for the sale (samples): ${s.closeHow.join(' / ') || '(none)'}`,
  ].join('\n');
}
export const evidenceOf = (s: TeamStats) => `Counted from ${s.n} team presentations, ${day(s.from)} to ${day(s.to)}`;

// ---------- the weekly learning ----------
export const KNOW_TOOL = {
  name: 'update_knowledge',
  description: 'Add or update the "From our team" cards in the coaching knowledge base.',
  input_schema: {
    type: 'object' as const,
    properties: {
      cards: { type: 'array', description: 'Up to 4 cards. To refresh an existing team card, give its id; otherwise leave id empty for a new card.',
        items: { type: 'object', properties: {
          id: { type: 'string', description: 'An existing team card id to update, or empty for a new card.' },
          topic: { type: 'string', description: 'Two to four words, like "Bring the spouse".' },
          number: { type: 'string', description: 'The headline number, copied from the counts given, like "58% vs 21% close rate". At most 32 characters.' },
          what: { type: 'string', description: 'What our numbers show, in one to three plain sentences. Only numbers given to you. Say plainly when a group is small (under 15).' },
          try: { type: 'string', description: 'What to do on the next presentation, one or two sentences, concrete.' },
        }, required: ['id', 'topic', 'number', 'what', 'try'] } },
      learned: { type: 'string', description: 'One sentence for the log: what changed this week. Empty if nothing.' },
    },
    required: ['cards', 'learned'],
  },
};

export const KNOW_PROMPT = `You keep the coaching knowledge base for a team of independent Globe Life agents who give video presentations to union and transport workers (life, accident and health coverage).
Once a week you get Dispatch's counts from the team's own presentations (sold vs not sold), the cards the team already has, and the research cards.
Write or refresh up to 4 "From our team" cards: the clearest differences between presentations that sold and ones that didn't. Rules:
- Use only numbers that appear in the counts. Never invent or round them differently. Every card's headline number must be in the counts.
- Prefer big, practical differences an agent can act on tomorrow. Skip differences under about 10 points.
- When the counts are small (under 15 in a group), say "early numbers" in the card.
- Refresh an existing team card (give its id) when its topic is still true but the numbers moved; don't make a second card on the same topic.
- Don't repeat a research card; you may say our team matches or differs from it.
- Plain, warm words for agents, no jargon, no dashes as punctuation. Save with the update_knowledge tool.`;

const clean = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (t: string) => 'team-' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

/** What Claude reads for the weekly run. */
export function knowInput(k: Knowledge, s: TeamStats): string {
  return [`# Counts from our team\n${statsText(s)}`,
    `# Our team cards now (id | topic | number | what)\n${k.cards.map(c => `${c.id} | ${c.topic} | ${c.number} | ${c.what}`).join('\n') || '(none yet)'}`,
    `# Research cards (for reference)\n${BENCHMARKS.map(b => `- ${b.topic}: ${b.number}`).join('\n')}`].join('\n\n');
}

/** Files Claude's answer into the knowledge base. Unknown ids become new cards; at most 4 changes a run. */
export function applyKnow(k: Knowledge, input: unknown, s: TeamStats, now: number): Knowledge {
  const x = input as { cards?: unknown; learned?: unknown } | null;
  const cards = [...k.cards];
  const ev = evidenceOf(s);
  const list = Array.isArray(x?.cards) ? (x!.cards as Record<string, unknown>[]).slice(0, 4) : [];
  for (const c of list) {
    const topic = clean(c?.topic, 40), number = clean(c?.number, 40), what = clean(c?.what, 500), tr = clean(c?.try, 300);
    if (!topic || !number || !what || !tr) continue;
    const at = cards.findIndex(o => o.id === clean(c.id, 60) || o.topic.toLowerCase() === topic.toLowerCase());
    if (at >= 0) { cards[at] = { ...cards[at], topic, number, what, try: tr, evidence: ev, updatedAt: now }; continue; }
    let id = slug(topic); while (cards.some(o => o.id === id)) id += '-2';
    cards.push({ id, topic, number, what, try: tr, evidence: ev, origin: 'team', addedAt: now, updatedAt: now, sources: [] });
  }
  const learned = clean(x?.learned, 300);
  return { ...k, cards, updatedAt: now, log: learned ? [{ at: now, text: learned }, ...k.log].slice(0, 30) : k.log };
}

export const setHidden = (k: Knowledge, id: string, hide: boolean): Knowledge =>
  ({ ...k, hidden: hide ? [...new Set([...k.hidden, id])] : k.hidden.filter(h => h !== id) });
