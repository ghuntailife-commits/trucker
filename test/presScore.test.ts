// Presentation scorecard (George, 2026-12-02). Made-up presentations.
import { describe, expect, it } from 'vitest';
import { readPresTool, scoreSums, PRES_STAGES } from '../src/meet/present';
import { demoPresentations } from '../src/meet/presDemo';

const base = { summary: 'Went through it.', outcome: 'Sold', objections: [], why_not: [], close_asked: true, close_how: 'Asked', products: [], went_well: '', try_next: '', exchanges: [], facts: [] };

describe('presentation scorecard', () => {
  it('reads the slide scores in deck order and keeps numbers in range', () => {
    const got = readPresTool({ ...base, score: 14, minutes: 40, talk_share: 70, plan_offered: 'Gold', plan_chosen: 'Gold', monthly: '88.5', spouse: true, referrals_asked: true, referrals: 3,
      stages: [{ stage: 'DocuSign', covered: true, score: 5, note: 'Smooth' }, { stage: 'Opening', covered: true, score: 9, note: '' }, { stage: 'Catch-up program', covered: false, score: 4, note: '' }, { stage: 'Nope', covered: true, score: 3 }] })!;
    expect(got.tags.v).toBe(2);
    expect(got.tags.stages!.map(x => [x.stage, x.score])).toEqual([['Opening', 5], ['Catch-up program', 0], ['DocuSign', 5]]);
    expect([got.tags.score, got.tags.monthly, got.tags.planChosen, got.tags.referrals]).toEqual([10, 88.5, 'Gold', 3]);
  });
  it('an old read has no scorecard', () => {
    expect(readPresTool(base)!.tags.v).toBeUndefined();
  });
  it('sums the strongest and weakest slides, objections and plans', () => {
    const s = scoreSums(demoPresentations('a', Date.now()).map(r => r.tags!));
    expect(s.scored).toBe(3);
    expect(s.stages).toHaveLength(PRES_STAGES.length);
    expect(s.strongest[0].covered).toBeGreaterThan(1);
    expect(s.strongest.map(x => x.stage)).toContain('No-cost benefits');
    expect(s.weakest.map(x => x.stage)).toContain('Whole life vs term');
    expect(s.plans.find(p => p.plan === 'Gold')).toMatchObject({ offered: 1, sold: 1 });
    expect(s.objAnswers.find(o => o.objection === 'Already has coverage')?.saved).toBe(1);
    expect(s.referrals).toBe(4);
  });
});
