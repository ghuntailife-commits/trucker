import { describe, expect, it } from 'vitest';
import { addRebuttals, grouped, quickSplit, rebuttalsText, removeRebuttal, objKey } from '../src/coach/rebuttals';

describe('team rebuttals', () => {
  it('splits Objection / Rebuttal text and files known objections under the library', () => {
    const d = quickSplit('Objection: I need to talk to my wife\nRebuttal: Is she home right now? I can walk her through it.\n\nObjection: Gas prices are killing me\nRebuttal: I hear you, that is why this costs less than a tank a month.');
    expect(d).toHaveLength(2);
    expect(d[0].obj).toBe('spouse');
    expect(d[1].obj).toBe('x:gas-prices-are-killing-me');
  });
  it('adds, skips exact repeats, groups, removes and writes the Spotter source', () => {
    let { store, added } = addRebuttals({ items: [] }, [{ obj: 'price', say: 'What would feel comfortable each month?' }, { obj: 'x:new', label: 'My dog ate it', say: 'Let us start fresh today then.' }], 'Marshall', 'george', 1);
    expect(added).toBe(2);
    const again = addRebuttals(store, [{ obj: 'price', say: 'what would feel comfortable each month' }], 'X', 'george', 2);
    expect(again.added).toBe(0);
    const g = grouped(store);
    expect(g.map(x => x.obj)).toEqual(['price', 'x:my-dog-ate-it']);
    expect(rebuttalsText(store)).toContain('(from Marshall)');
    store = removeRebuttal(store, store.items[0].id);
    expect(store.items).toHaveLength(1);
  });
  it('a new objection worded like a library one joins it', () => {
    expect(objKey({ obj: 'x:whatever', label: 'I need to think about it', say: 'x' }).obj).toBe('think');
  });
});
