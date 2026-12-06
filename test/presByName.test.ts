import { describe, expect, it } from 'vitest';
import { nameFromNote, personByName } from '../src/meet/present';

const people = [
  { id: 'a', n: 'Nelson Shendow', p: '1' }, { id: 'b', n: 'Mass Ndao', p: '2' }, { id: 'c', n: 'Cameron Lewis', p: '3' },
  { id: 'd', n: 'Earnest Knowles', p: '4' }, { id: 'e', n: 'Sam Jones', p: '5' }, { id: 'f', n: 'Sara Jones', p: '6' },
];
describe('presentation names', () => {
  it('reads the name from the notes', () => {
    expect(nameFromNote('George Hunt presented to Mass Ndao, a Teamsters Local 391 member')).toBe('Mass Ndao');
    expect(nameFromNote('George met with James Yates, a UPS package handler')).toBe('James Yates');
    expect(nameFromNote('Gracie followed up with John Banner, a FedEx employee')).toBe('John Banner');
    expect(nameFromNote('Jimmy Fields, a former Performance Food Group worker, joined')).toBe('Jimmy Fields');
    expect(nameFromNote('George met with Cam, a part-time UPS worker')).toBe('Cam');
  });
  it('finds the one contact with that name', () => {
    expect(personByName('Mass Ndao', people)?.id).toBe('b');
    expect(personByName('Cam Lewis', people)?.id).toBe('c');
    expect(personByName('Ernest Knowles', people)?.id).toBe('d');
    expect(personByName('Cam', people)).toBeNull();
    expect(personByName('James Yates', people)).toBeNull();
    expect(personByName('Sa Jones', people)).toBeNull();   // two fit
  });
});
