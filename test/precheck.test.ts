import { describe, it, expect } from 'vitest';
import { blankHealth, healthText, healthSearches, parsePrecheck, formsFor } from '../src/arc/precheck';

describe('health precheck', () => {
  const a = { ...blankHealth(), ft: '5', inch: '9', lb: '236', tobacco: 'no' as const, conds: ['bp', 'diabetes'], details: { diabetes: 'metformin 500 mg, A1C 7' }, meds: ['Lisinopril'] };
  it('writes the answers out', () => {
    const t = healthText(a);
    expect(t).toContain('69 inches');
    expect(t).toContain('Diabetes: metformin 500 mg, A1C 7');
    expect(t).toContain('Medications: Lisinopril');
  });
  it('searches each condition and the combination', () => {
    const s = healthSearches(a, 'lisinopril');
    expect(s.some(x => x.includes('hypertension'))).toBe(true);
    expect(s.some(x => x.includes('combination'))).toBe(true);
    expect(s.some(x => x.includes('build chart'))).toBe(true);
  });
  it('picks questionnaires from the conditions', () => { expect(formsFor(a)).toEqual(['bp', 'diabetic']); });
  it('reads Claude’s JSON and drops bad parts', () => {
    const r = parsePrecheck('x {"cls":"trial","summary":"s","reasons":[{"level":"ok","title":"A","detail":"d","sources":[1,9]},{"level":"trial","title":"B","sources":[2]}],"forms":["bp","nope"],"ask":["q"]}', 2);
    expect(r?.cls).toBe('Trial');
    expect(r?.reasons[0].title).toBe('B');
    expect(r?.reasons[1].sources).toEqual([1]);
    expect(r?.forms).toEqual(['bp']);
    expect(parsePrecheck('nothing', 1)).toBeNull();
  });
});
