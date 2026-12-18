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

import { findObjections } from '../src/coach/rebuttals';
describe('quick rebuttals search', () => {
  it('finds the objection from a few typed words', () => {
    expect(findObjections('needs to talk to wife', [])[0].obj).toBe('spouse');
    expect(findObjections('not looking for insurance', [])[0].obj).toBe('notneeded');
    expect(findObjections('too expensive', [])[0].obj).toBe('price');
    expect(findObjections('think about it', [])[0].obj).toBe('think');
    expect(findObjections('', [])).toEqual([]);
  });
  it('finds a team-only objection by its wording', () => {
    const team = [{ id: 'a', obj: 'x:gas-prices', label: 'Gas prices are killing me', say: 'I hear you.', from: 'M', at: 1, by: 'g' }];
    expect(findObjections('gas prices', team)[0].obj).toBe('x:gas-prices');
  });
});

import { setHidden, visibleStarter, starterKey } from '../src/coach/rebuttals';
describe('hiding starter rebuttals', () => {
  it('hides and shows a starter line, and keeps it through other changes', () => {
    const all = visibleStarter({}, 'spouse').length;
    let s = setHidden({ items: [] }, starterKey('spouse', 0), true);
    expect(visibleStarter(s, 'spouse')).toHaveLength(all - 1);
    s = addRebuttals(s, [{ obj: 'spouse', say: 'Is she home right now? Let us bring her in.' }], '', 'george', 5).store;
    expect(s.hidden).toEqual(['spouse:0']);
    s = setHidden(s, 'spouse:0', false);
    expect(visibleStarter(s, 'spouse')).toHaveLength(all);
  });
});

import { rankTeam } from '../src/coach/teamRebuttals';
import { objectionFor } from '../src/coach/objections';
describe('where we lose', () => {
  it('counts each objection once per presentation that did not close', () => {
    const tags = (presOutcome: string, whyNot: string[], ex: { objection: string; contactSaid: string }[] = []) => ({ presOutcome, whyNot, exchanges: ex.map(e => ({ ...e, agentSaid: 'x', result: 'lost' })) }) as never;
    const t = rankTeam([
      { agent: 'a', at: 1, tags: tags('No sale', ['Said it was outside their budget', 'Money is tight this month'], [{ objection: 'Need to talk to spouse', contactSaid: 'ask my wife' }]) },
      { agent: 'a', at: 2, tags: tags('Follow-up set', ['Thought the whole package was free']) },
      { agent: 'a', at: 3, tags: tags('Sold', ['budget']) },
    ]);
    const by = Object.fromEntries(t.map(x => [x.id, x.lost]));
    expect(by.price).toBe(1); expect(by.spouse).toBe(1); expect(by.free).toBe(1);
  });
  it('bank info is its own objection, not trust', () => {
    expect(objectionFor('', 'refused to give banking info by phone')?.id).toBe('bank');
    expect(objectionFor('', 'Never asked for the sale; only offered to send free info')?.id).not.toBe('free');
  });
});
