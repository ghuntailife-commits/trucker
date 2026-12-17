import { describe, expect, it } from 'vitest';
import { rebuttalCard, splitNext } from '../src/arc/kb';

const ANSWER = `KEY: The key is to **agree with them without agreeing the talk is unnecessary**.
APPROACH: The natural, low-pressure rebuttal (Dispatch / our team)
SAY: "Absolutely, and I wouldn't expect you to be. Fair enough?" [1]
WHY: It agrees first, so they say yes before you go on.

APPROACH: The eligibility approach (Spotter's suggestion)
SAY: "I completely understand. When people finally decide they need it,
they're not always able to qualify."
MEMORIZE: "Is that because you've taken care of everything, or it just hasn't been on your mind?"
TIP: Then stop talking.
NEXT: What if they have coverage at work? | How do I handle call me back later? | What if they're young?`;

describe('rebuttal answer card', () => {
  it('reads key, approaches with credit, memorize and tip', () => {
    const { text, next } = splitNext(ANSWER);
    expect(next).toHaveLength(3);
    const c = rebuttalCard(text)!;
    expect(c.key).toContain('**agree with them');
    expect(c.approaches).toHaveLength(2);
    expect(c.approaches[0]).toMatchObject({ name: 'The natural, low-pressure rebuttal', from: 'Dispatch / our team' });
    expect(c.approaches[0].why).toContain('agrees first');
    expect(c.approaches[1].say).toContain('not always able to qualify');
    expect(c.memorize).toContain('taken care of everything');
    expect(c.tip).toBe('Then stop talking.');
  });
  it('is null for an underwriting answer', () => {
    expect(rebuttalCard('VERDICT: Trial\nInsulin is an automatic trial [1]')).toBeNull();
  });
});
