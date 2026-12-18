import { describe, expect, it } from 'vitest';
import { parseConditions, searchContacts } from '../src/search/conditions';
import { contact } from './helpers';

const now = Date.UTC(2026, 11, 18, 15);
const young = contact({ id: 'y', first: 'Ann', last: 'Young', phone: '6155550101', notes: 'Age 27', zone: 'CT', state: 'TN', dials: 2 });
const mid = contact({ id: 'm', first: 'Bo', last: 'Middle', phone: '9015550102', notes: 'Age 44 (DOB 3/2/1982)', zone: 'ET', tag: 'ASKED FOR A CALLBACK', dials: 6 });
const old = contact({ id: 'o', first: 'Cy', last: 'Elder', phone: '3055550103', notes: 'Age 71', zone: 'CT', tag: 'NO SHOWED', dials: 0 });
const none = contact({ id: 'n', first: 'Di', last: 'Noage', phone: '6155550104', zone: 'PT' });
const all = [young, mid, old, none];
const ids = (q: string) => searchContacts(all, q, now).hits.map(c => c.id).sort();

describe('plain-English search (George, 2026-12-18)', () => {
  it('ages', () => {
    expect(ids('contacts under 30')).toEqual(['y']);
    expect(ids('over 40')).toEqual(['m', 'o']);
    expect(ids('seniors')).toEqual(['o']);
    expect(ids('40s')).toEqual(['m']);
    expect(ids('between 25 and 50')).toEqual(['m', 'y']);
  });
  it('kinds, zones and dials together', () => {
    expect(ids('callbacks')).toEqual(['m']);
    expect(ids('callbacks and no-shows')).toEqual(['m', 'o']);
    expect(ids('central')).toEqual(['o', 'y']);
    expect(ids('no-shows in central')).toEqual(['o']);
    expect(ids('5+ dials')).toEqual(['m']);
    expect(ids('under 3 dials')).toEqual(['n', 'o', 'y']);
    expect(ids('area code 615')).toEqual(['n', 'y']);
  });
  it('leftover words still search names', () => {
    expect(ids('central young')).toEqual(['y']);
    expect(parseConditions('under 30 texas').rest).toBe('texas');
  });
  it('plain searches are unchanged', () => {
    expect(searchContacts(all, 'Elder', now).understood).toEqual([]);
    expect(ids('Elder')).toEqual(['o']);
  });
});

describe('ages from lookup notes (George, 2026-12-18)', () => {
  it('reads "age 52 fits…" but not a search range, and says how many have an age', () => {
    const a = contact({ id: 'a', phone: '6155550131', notes: 'Matched on LinkedIn; age 52 fits UPS since 2015' });
    const r = contact({ id: 'r', phone: '6155550132', notes: 'age 40-55 search returned 3 matches' });
    expect(searchContacts([a, r], 'over 50', now).hits.map(c => c.id)).toEqual(['a']);
    expect(searchContacts([a, r], 'over 50', now).ageKnown).toBe(1);
  });
});
