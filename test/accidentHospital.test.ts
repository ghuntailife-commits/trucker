import { describe, expect, test } from 'vitest';
import { lookupCode } from '../src/ail/dictionary';
import { classifyCoverage } from '../src/ail/coverage';
import { coverageKind, hospitalBenefits, isAccidentHospital, unclassifiedPlans, type PosPolicy } from '../src/pos/policy';

// Agency owner, 2026-12-22: A71MRIFL is an A71000 accident hospital policy; its line's amount is the daily hospital
// benefit. The AD&D line ($0.00) is the built-in benefit, included in the same premium.
describe('A71000 accident hospital and its AD&D line', () => {
  test('AD&D reads as accidental death & dismemberment, not the cancer row the scan ran together', () => {
    for (const c of ['AD&D', 'ADD']) {
      const e = lookupCode(c).entry!;
      expect(e.productType).toBe('accident');
      expect(e.agentDescription).toMatch(/Accidental death & dismemberment/);
      expect(e.agentDescription).not.toMatch(/cancer/i);
      expect(classifyCoverage(c).kind).toBe('acc');
    }
    expect(lookupCode('ADB').entry!.code).toBe('ADB');
  });

  test('A71MRIFL is an accident hospital policy, never life or AD&D', () => {
    const e = lookupCode('A71MRIFL').entry!;
    expect(e.productType).toBe('hospital');
    expect(e.agentDescription).toMatch(/^Accident hospital policy/);
    expect(e.agentDescription).toMatch(/daily hospital benefit/);
    expect(e.notes[0]).toMatch(/A71000/);
    expect(classifyCoverage('A71MRIFL').kind).toBeNull();
    expect(coverageKind('A71MRIFL')).toBeNull();
    expect(isAccidentHospital('a71mrifl')).toBe(true);
  });

  test('only form A71000 rows are treated this way; other accident hospital rows stay unconfirmed', () => {
    expect(isAccidentHospital('A74M')).toBe(false);
    expect(isAccidentHospital('WA70M')).toBe(false);
    expect(isAccidentHospital('WLR3MN')).toBe(false);
  });

  test('POS: the $400 line is a daily benefit kept out of totals; the $40,000 AD&D counts as accidental', () => {
    const p = { plans: [
      { plan: 'A71MRIFL', coverage: 400, annPrem: 71.28, cease: '10/74', age: '50' },
      { plan: 'AD&D', coverage: 40000, annPrem: 0, cease: '10/74', age: '50' },
    ] } as unknown as PosPolicy;
    expect(coverageKind('AD&D')).toBe('acc');
    expect(hospitalBenefits([p])).toEqual([{ plan: 'A71MRIFL', perDay: 400 }]);
    expect(unclassifiedPlans([p])).toEqual([]);
  });
});
