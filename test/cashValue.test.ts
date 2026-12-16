import { describe, expect, it } from 'vitest';
import { cashValues, modalPremium, planFor, ratePer1000 } from '../src/calc/cashValue';

const at = (r: ReturnType<typeof cashValues>, age: number) => { if ('why' in r) throw new Error(r.why); return r.rows.find(x => x.age === age)!; };

describe('cash value calculator (AIL 2025 rate book)', () => {
  it('prices whole life like the rate book', () => {
    expect(ratePer1000('WL', 30, 'M', false)).toBe(17.01);
    expect(modalPremium(17.01 * 15, 'mbd')).toBe(21.27);
    expect(ratePer1000('SL', 30, 'M', false)).toBe(10.43);
    expect(ratePer1000('EX', 80, 'F', true)).toBe(198.89);
  });
  it('picks the plan by face amount', () => {
    expect(planFor(30, 15000)).toEqual({ plan: 'WL' });
    expect(planFor(30, 50000)).toEqual({ plan: 'PR' });
    expect(planFor(30, 100000)).toEqual({ plan: 'EX' });
    expect(planFor(30, 150000)).toEqual({ plan: 'SL' });
    expect(planFor(5, 20000)).toEqual({ plan: 'PR' });
    expect('why' in planFor(65, 20000)).toBe(true);
  });
  it('matches the printed nonforfeiture values', () => {
    const m = cashValues({ age: 30, sex: 'M', tobacco: false, face: 15000, mode: 'mbd' });
    expect(at(m, 65).cv).toBe(5226); expect(at(m, 65).pu).toBe(12015);
    const f = cashValues({ age: 30, sex: 'F', tobacco: false, face: 15000, mode: 'mbd' });
    expect(at(f, 65).cv).toBe(4694); expect(at(f, 65).pu).toBe(11955);
    const t = cashValues({ age: 30, sex: 'M', tobacco: true, face: 30000, mode: 'mbd' });
    expect(at(t, 65).cv).toBe(10452);
    const kid = cashValues({ age: 0, sex: 'M', tobacco: false, face: 10000, mode: 'mbd' });
    expect(at(kid, 20)).toMatchObject({ cv: 350, pu: 4310 }); expect(at(kid, 65)).toMatchObject({ cv: 4065, pu: 9350 });
  });
  it('adds up what was paid in', () => {
    const m = cashValues({ age: 30, sex: 'M', tobacco: false, face: 15000, mode: 'mbd' });
    expect(at(m, 35).paid).toBe(21.27 * 12 * 5);
  });
});
