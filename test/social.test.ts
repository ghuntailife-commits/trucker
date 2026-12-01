import { describe, expect, it } from 'vitest';
import { applySocial, emptySocial, likedBy, newReactions, salesOf, socialByItem } from '../src/team/social';

describe('likes and comments on sales', () => {
  it('likes once, unlikes, and trims comment text', () => {
    let s = applySocial(emptySocial('Pat Vale'), { do: 'like', item: 'sale:a:1' }, 1);
    s = applySocial(s, { do: 'like', item: 'sale:a:1' }, 2);
    expect(s.likes).toEqual(['sale:a:1']);
    s = applySocial(s, { do: 'comment', item: 'sale:a:1', text: '  Great   work!  ', id: 'c1' }, 3);
    s = applySocial(s, { do: 'comment', item: 'sale:a:1', text: 'again', id: 'c1' }, 4);   // the same comment sent twice
    s = applySocial(s, { do: 'comment', item: 'sale:a:1', text: '   ', id: 'c2' }, 5);
    expect(s.comments).toEqual([{ id: 'c1', item: 'sale:a:1', text: 'Great work!', at: 3 }]);
    s = applySocial(applySocial(s, { do: 'unlike', item: 'sale:a:1' }, 6), { do: 'uncomment', id: 'c1' }, 7);
    expect(s).toEqual({ name: 'Pat Vale', likes: [], comments: [] });
  });
  it('groups everyone by sale, comments oldest first', () => {
    const by = socialByItem({
      pat: { name: 'Pat Vale', likes: ['s1'], comments: [{ id: 'b', item: 's1', text: 'second', at: 20 }] },
      lee: { name: 'Lee Marsh', likes: ['s1', 's2'], comments: [{ id: 'a', item: 's1', text: 'first', at: 10 }] },
    });
    expect(by.get('s1')!.likes.map(l => l.agent)).toEqual(['lee', 'pat']);
    expect(by.get('s1')!.comments.map(c => c.text)).toEqual(['first', 'second']);
    expect(by.get('s2')!.likes).toHaveLength(1);
  });
  it('says who liked it', () => {
    const l = (agent: string, name: string) => ({ agent, name });
    expect(likedBy([], 'me')).toBe('');
    expect(likedBy([l('me', 'Me Me'), l('pat', 'Pat Vale')], 'me')).toBe('Liked by you and Pat');
    expect(likedBy([l('a', 'Ann B'), l('pat', 'Pat Vale'), l('lee', 'Lee Marsh'), l('me', 'Me')], 'me')).toBe('Liked by you, Ann and 2 others');
  });
  it('keeps only sales, newest first', () => {
    const f = (id: string, kind: 'sale' | 'booked', at: number) => ({ id, kind, at, agent: 'a', name: 'A' });
    expect(salesOf([f('1', 'sale', 1), f('2', 'booked', 5), f('3', 'sale', 9)]).map(x => x.id)).toEqual(['3', '1']);
  });
  it('tells the seller about new likes and comments from others, once', () => {
    const mine = [{ id: 'sale:me:1', kind: 'sale' as const, at: 1, agent: 'me', name: 'Me', alp: 1840 }, { id: 'sale:pat:9', kind: 'sale' as const, at: 2, agent: 'pat', name: 'Pat Vale', alp: 500 }];
    const parts = {
      me: { name: 'Me', likes: ['sale:me:1'], comments: [] },
      pat: { name: 'Pat Vale', likes: ['sale:me:1', 'sale:pat:9'], comments: [{ id: 'c1', item: 'sale:me:1', text: 'Huge!', at: 5 }] },
    };
    expect(newReactions(parts, 'me', mine, null, 10).notes).toEqual([]);   // first look: nothing announced
    const r = newReactions(parts, 'me', mine, new Set(), 10);
    expect(r.notes.map(n => n.text)).toEqual(['Pat liked your $1,840 sale', 'Pat commented on your $1,840 sale']);
    expect(r.notes[1].sub).toBe('Huge!');
    expect(newReactions(parts, 'me', mine, new Set(r.keys), 11).notes).toEqual([]);
  });
});
