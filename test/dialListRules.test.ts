import { describe, expect, it } from 'vitest';
import { BUILT_IN, buildList, groupMatches, recipeName, wordsMatch, type Group } from '../src/contacts/dialList';
import { contact } from './helpers';

const now = Date.UTC(2026, 11, 17, 18);
const ctx = { now, lost: new Set<string>() };
const g = (x: Partial<Group>): Group => ({ pick: 'any', states: [], ...x });

describe('dialing lists by age, company and list (George, 2026-12-17)', () => {
  const young = contact({ id: 'y', phone: '6155550101', notes: 'Age 42 (DOB 3/2/1984)', company: 'UPS Freight', job: 'Driver' });
  const senior = contact({ id: 's', phone: '6155550102', notes: 'Age 71', company: 'FedEx', list: 'Hardcards' });
  const noAge = contact({ id: 'n', phone: '6155550103', company: 'Ups and Downs LLC' });
  const groups = contact({ id: 'g', phone: '6155550104', company: 'Trucking Groups Inc' });
  it('age ranges use the birthday or age in the notes and skip contacts with no age', () => {
    expect(groupMatches(g({ ageMax: 49 }), young, ctx)).toBe(true);
    expect(groupMatches(g({ ageMax: 49 }), senior, ctx)).toBe(false);
    expect(groupMatches(g({ ageMin: 65 }), senior, ctx)).toBe(true);
    expect(groupMatches(g({ ageMin: 65 }), noAge, ctx)).toBe(false);
  });
  it('company or job words match whole words, any of them', () => {
    expect(wordsMatch('UPS', 'UPS Freight Driver')).toBe(true);
    expect(wordsMatch('ups', 'Trucking Groups Inc')).toBe(false);
    expect(groupMatches(g({ words: 'UPS' }), young, ctx)).toBe(true);
    expect(groupMatches(g({ words: 'UPS' }), groups, ctx)).toBe(false);
    expect(groupMatches(g({ words: 'UPS, FedEx' }), senior, ctx)).toBe(true);
  });
  it('truckers or Hardcards only', () => {
    expect(groupMatches(g({ deck: 'hardcards' }), senior, ctx)).toBe(true);
    expect(groupMatches(g({ deck: 'truckers' }), senior, ctx)).toBe(false);
  });
  it('names and ready-made lists', () => {
    expect(recipeName({ name: '', groups: [g({ words: 'UPS', ageMax: 49 })] })).toBe('UPS anyone under 50');
    const seniors = BUILT_IN.find(r => r.name.startsWith('Seniors'))!;
    expect(buildList(seniors, [young, senior, noAge], ctx).ids).toEqual(['s']);
  });
});

describe('dialing lists by time zone (George, 2026-12-17)', () => {
  const east = contact({ id: 'e', phone: '6155550111', zone: 'ET' });
  const central = contact({ id: 'c', phone: '6155550112', zone: 'CT' });
  it('keeps only the chosen zone, and any zone when none is picked', () => {
    expect(groupMatches(g({ zone: 'CT' }), central, ctx)).toBe(true);
    expect(groupMatches(g({ zone: 'CT' }), east, ctx)).toBe(false);
    expect(groupMatches(g({}), east, ctx)).toBe(true);
    expect(recipeName({ name: '', groups: [g({ zone: 'CT', pick: 'fresh' })] })).toBe('CT fresh');
  });
});
