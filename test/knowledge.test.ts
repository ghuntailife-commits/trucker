import { describe, expect, it } from 'vitest';
import { allCards, applyKnow, emptyKnowledge, knowledgeText, setHidden, statsText, teamStats, type PresRow } from '../src/coach/knowledge';
import { BENCHMARKS } from '../src/coach/benchmarks';
import type { PresTags } from '../src/meet/present';

const NOW = Date.UTC(2026, 11, 4, 15);
const tags = (o: Partial<PresTags>): PresTags => ({ kind: 'presentation', presOutcome: 'No sale', outcome: 'Presented', objections: [], whyNot: [], closeAsked: false, closeHow: '',
  products: [], wentWell: '', tryNext: '', exchanges: [], facts: [], ...o });
const row = (i: number, o: Partial<PresTags>, wpm?: number): PresRow => ({ at: NOW - i * 3_600_000, agent: `a${i % 3}`, tags: tags(o), wpm });

describe('teamStats', () => {
  // 8 with spouse (6 sold), 12 without (2 sold), plus 2 unclear left out
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => row(i, { spouse: true, presOutcome: i < 6 ? 'Sold' : 'No sale', closeAsked: true, minutes: 50 }, 150)),
    ...Array.from({ length: 12 }, (_, i) => row(20 + i, { spouse: false, presOutcome: i < 2 ? 'Sold' : 'No sale', closeAsked: i < 6, minutes: 35, whyNot: i >= 2 ? ['Wanted to think'] : [] }, 190)),
    row(40, { presOutcome: 'Unclear', spouse: true }), row(41, { presOutcome: 'Unclear', spouse: true }),
  ];
  const s = teamStats(rows);
  it('counts only clear results', () => { expect(s.n).toBe(20); expect(s.sold).toBe(8); expect(s.agents).toBe(3); });
  it('splits close rate with vs without', () => {
    const sp = s.splits.find(x => x.label.startsWith('Spouse'))!;
    expect(sp).toMatchObject({ withN: 8, withSold: 6, withoutN: 12, withoutSold: 2 });
    expect(s.splits.find(x => x.label.startsWith('Agent asked for referrals'))).toBeUndefined();   // not known
  });
  it('averages sold vs not sold', () => {
    const m = s.means.find(x => x.label === 'Minutes')!;
    expect(m.sold).toBe(46.3); expect(m.nSold).toBe(8); expect(m.nNot).toBe(12);
  });
  it('gives Claude the counts in text', () => {
    const t = statsText(s);
    expect(t).toContain('20 (8 sold, close rate 40%)');
    expect(t).toContain('with 6/8 sold (75%); without 2/12 sold (17%)');
    expect(t).toContain('Wanted to think');
  });
});

describe('applyKnow', () => {
  const s = teamStats(Array.from({ length: 12 }, (_, i) => row(i, { presOutcome: i < 4 ? 'Sold' : 'No sale' })));
  it('adds new cards with evidence, refreshes by id or topic, caps at 4', () => {
    let k = applyKnow(emptyKnowledge(), { cards: [{ id: '', topic: 'Bring the spouse', number: '75% vs 17%', what: 'w', try: 't' }], learned: 'Spouse matters.' }, s, NOW);
    expect(k.cards).toHaveLength(1);
    expect(k.cards[0]).toMatchObject({ id: 'team-bring-the-spouse', origin: 'team', addedAt: NOW });
    expect(k.cards[0].evidence).toMatch(/^Counted from 12 team presentations/);
    expect(k.log[0].text).toBe('Spouse matters.');
    k = applyKnow(k, { cards: [{ id: 'team-bring-the-spouse', topic: 'Bring the spouse', number: '70% vs 20%', what: 'w2', try: 't2' }], learned: '' }, s, NOW + 1);
    expect(k.cards).toHaveLength(1);
    expect(k.cards[0]).toMatchObject({ number: '70% vs 20%', addedAt: NOW, updatedAt: NOW + 1 });
    k = applyKnow(k, { cards: Array.from({ length: 6 }, (_, i) => ({ id: '', topic: `Topic ${i}`, number: 'n', what: 'w', try: 't' })), learned: '' }, s, NOW);
    expect(k.cards).toHaveLength(5);
    k = applyKnow(k, { cards: [{ id: '', topic: '', number: 'n', what: 'w', try: 't' }], learned: '' }, s, NOW);
    expect(k.cards).toHaveLength(5);
  });
});

describe('allCards', () => {
  it('puts team cards first, hides what George hid, marks new ones', () => {
    let k = applyKnow(emptyKnowledge(), { cards: [{ id: '', topic: 'Ask for it', number: '13 of 13', what: 'w', try: 't' }], learned: '' }, teamStats([]), NOW);
    k = setHidden(k, 'pace', true);
    const cards = allCards(k, NOW);
    expect(cards[0]).toMatchObject({ origin: 'team', group: 'team', isNew: true });
    expect(cards.some(c => c.id === 'pace')).toBe(false);
    expect(cards).toHaveLength(BENCHMARKS.length);   // +1 team, -1 hidden
    expect(allCards(k, NOW, true)).toHaveLength(BENCHMARKS.length + 1);
    expect(allCards(k, NOW + 8 * 86_400_000)[0].isNew).toBe(false);
    expect(setHidden(k, 'pace', false).hidden).toEqual([]);
    const t = knowledgeText(cards);
    expect(t).toContain('What is working on our own team');
    expect(t).not.toContain('Talking speed');
  });
  it('works with nothing saved yet', () => { expect(allCards(null, NOW)).toHaveLength(BENCHMARKS.length); });
});
