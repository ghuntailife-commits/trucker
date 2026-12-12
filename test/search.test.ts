// Smart search. All contacts are made up.
import { describe, it, expect } from 'vitest';
import { smartSearch, contactFields, parseQuery } from '../src/search/smart';

const mk = (id: string, o: Record<string, unknown>) => ({ id, first: '', last: '', phone: '', backup: '', company: '', job: '', city: '', state: '', list: 'Texas', notes: '', ...o });
const rows = [
  mk('a', { first: 'Johnny', last: 'Testerson', phone: '(555) 201-4567', company: 'Acme Freight', city: 'Dallas', state: 'TX' }),
  mk('b', { first: 'Maria', last: 'Madeup', phone: '555-777-1234', backup: '555 888 4567', company: 'Teamsters Local 705', state: 'IL' }),
  mk('c', { first: 'John', last: 'Smithfake', phone: '5559994321', company: 'Road Kings', job: 'Driver', city: 'Akron', state: 'OH', notes: '12/1: wants a callback after the holidays' }),
  mk('d', { first: 'Johnson', last: 'Doe', phone: '+1 555 123 0000', company: 'Big Rig LLC', state: 'FL', email: 'jdoe@example.com' }),
];
const ids = (q: string) => smartSearch(rows, q, contactFields).hits.map(r => r.id);

describe('smart search', () => {
  it('finds the last 4 digits of either phone, best first', () => {
    expect(ids('4567').sort()).toEqual(['a', 'b']);
    expect(ids('(555) 201-4567')).toEqual(['a']);
    expect(ids('15551230000')).toEqual(['d']);
  });
  it('matches every word in any field, in any order', () => {
    expect(ids('smithfake john')).toEqual(['c']);
    expect(ids('john akron')).toEqual(['c']);
    expect(ids('local')).toEqual(['b']);
    expect(ids('local 705')).toEqual(['b']);
    expect(ids('ohio')).toEqual(['c']);
    expect(ids('jdoe@example')).toEqual(['d']);
    expect(ids('holidays')).toEqual(['c']);
  });
  it('puts an exact name ahead of a name that only starts the same', () => {
    expect(ids('john')[0]).toBe('c');
    expect(ids('john')).toContain('d');
  });
  it('shows close matches for a typo', () => {
    const r = smartSearch(rows, 'testersen', contactFields);
    expect(r.close).toBe(true);
    expect(r.hits.map(x => x.id)).toEqual(['a']);
  });
  it('reads a typed phone number as one number', () => {
    expect(parseQuery('(555) 201-4567').phone).toBe('5552014567');
    expect(parseQuery('john 4567').words).toEqual(['john', '4567']);
  });
  it('searches 32,000 contacts quickly', () => {
    const big = Array.from({ length: 32000 }, (_, i) => mk(`x${i}`, { first: `Made${i}`, last: 'Up', phone: `555${String(i).padStart(7, '0')}`, company: i % 7 ? 'Freight Co' : 'Local 100', city: 'Town' }));
    smartSearch(big, 'warm up', contactFields);
    const t = performance.now();
    const r = smartSearch(big, '0123', contactFields, 25);
    const r2 = smartSearch(big, 'local town', contactFields, 25);
    expect(r.hits.length).toBeGreaterThan(0);
    expect(r2.total).toBeGreaterThan(4000);
    expect(performance.now() - t).toBeLessThan(400);
  });
});
describe('typos', () => {
  it('forgives two swapped letters', () => {
    const r = smartSearch(rows, 'tsetersoN', contactFields);
    expect(r.hits.map(x => x.id)).toEqual(['a']);
  });
});
