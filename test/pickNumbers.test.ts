import { describe, expect, it } from 'vitest';
import { pickedTargets } from '../src/twilio/plan';
import { AREA } from '../src/contacts/zones';

const areaState = (c: string) => AREA.get(c)?.state;
const stateCodes = (st: string) => [...AREA].filter(([, v]) => v.state === st).map(([k]) => k).sort();

describe('numbers in a state or area codes the admin picks (George, 2026-12-17)', () => {
  it('a state means every area code in it', () => {
    const r = pickedTargets('MN', 1, areaState, stateCodes);
    expect(r.targets.map(t => t.areaCode)).toEqual(['218', '320', '507', '612', '651', '763', '952']);
    expect(r.targets.every(t => t.state === 'MN')).toBe(true);
  });
  it('area codes, several each, and words it does not know', () => {
    const r = pickedTargets('612, 651 xyz', 2, areaState, stateCodes);
    expect(r.targets.map(t => t.key)).toEqual(['pick:612:0', 'pick:612:1', 'pick:651:0', 'pick:651:1']);
    expect(r.bad).toEqual(['XYZ']);
  });
});
