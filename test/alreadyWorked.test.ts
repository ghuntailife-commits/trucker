import { describe, expect, it } from 'vitest';
import { alreadyWorked, type LibraryContact } from '../src/library/library';

const lib = (over: Partial<LibraryContact>): LibraryContact => ({ id: 'L1', first: 'Avery', last: 'Test', phone: '', job: 'Driver', company: 'Acme Freight', city: 'Dallas', state: 'TX',
  linkedin: '', backup: '', notes: '', givenTo: '', givenAt: null, ...over });
const ag = (name: string, c: object) => ({ name, contacts: [{ first: 'Avery', last: 'Test', phone: '', backup: '', linkedin: '', state: 'TX', company: '', city: '', ...c }] });
const NOW = Date.UTC(2026, 11, 19);

describe('library contacts an agent already works', () => {
  it('matches by phone, LinkedIn, or name + state + company', () => {
    expect(alreadyWorked([lib({ phone: '(214) 555-0150' })], [ag('Gracie', { phone: '214-555-0150', first: 'X' })], NOW).get('L1')).toBe('Gracie');
    expect(alreadyWorked([lib({ linkedin: 'https://www.linkedin.com/in/avery-test/' })], [ag('Ivan', { linkedin: 'linkedin.com/in/avery-test', first: 'X' })], NOW).get('L1')).toBe('Ivan');
    expect(alreadyWorked([lib({})], [ag('Dan', { company: 'ACME freight' })], NOW).get('L1')).toBe('Dan');
  });
  it('a same name at a different company, a given-out or resting contact is left alone', () => {
    expect(alreadyWorked([lib({})], [ag('Dan', { company: 'Other Co' })], NOW).size).toBe(0);
    expect(alreadyWorked([lib({ company: '', city: '' })], [ag('Dan', {})], NOW).size).toBe(0);
    expect(alreadyWorked([lib({ givenTo: 'Sam' })], [ag('Dan', { company: 'Acme Freight' })], NOW).size).toBe(0);
    expect(alreadyWorked([lib({ restUntil: NOW + 1e9 })], [ag('Dan', { company: 'Acme Freight' })], NOW).size).toBe(0);
  });
});
