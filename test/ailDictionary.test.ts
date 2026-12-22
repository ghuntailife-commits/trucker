import { describe, expect, test } from 'vitest';
import { codeKey, dictionaryStats, explainCode, familyStem, lookupCode, productFrom, searchDictionary, dictionaryLines, codesIn } from '../src/ail/dictionary';
import { calculationKind, classifyCoverage, compareWithDispatch } from '../src/ail/coverage';
import { dictionaryAnswer, dictionaryContext } from '../src/ail/spotter';
import { coverageKind } from '../src/pos/policy';

describe('AIL dictionary: reading the list', () => {
  test('every page was read and the counts hold', () => {
    const s = dictionaryStats();
    expect(s.pagesReviewed).toBe(129);
    expect(s.planRows).toBeGreaterThan(2700);
    expect(s.planEntries).toBeGreaterThan(2200);
    expect(s.byParse.clean).toBeGreaterThan(1900);
  });
  test('normalises case, spaces, punctuation and OCR zeros without losing the printed code', () => {
    expect(codeKey(' ltlr-mn ')).toBe('LTLRMN');
    expect(codeKey('RC2OM5O')).toBe('RC20M50');
    const l = lookupCode('rc2om5o');
    expect(l.match).toBe('exact');
    expect(l.entry?.productType).toBe('cancer');
  });
  test('cross references in cancer rows are not term insurance', () => {
    expect(productFrom('Lump Sum Cancer (REF TERM ENTRY-C55222)')).toBe('cancer');
    expect(productFrom('10 Yr Ren/Conv Male SM')).toBe('term');
    expect(productFrom('Whole Life Male Smoker')).toBe('whole_life');
    expect(productFrom('TERM ILL')).toBe('term'); // the word alone; coverage.ts keeps TERM ILL as a rider
    expect(productFrom('')).toBe('unknown');
  });
  test('well-read codes from the list', () => {
    const t = lookupCode('TRC10FN');
    expect(t.entry?.productType).toBe('term');
    expect(t.entry?.planCodes).toContain('5 230 45');
    expect(t.entry?.sources[0].page).toBe(83);
    expect(lookupCode('LWLRMN').entry?.productType).toBe('whole_life');
    expect(lookupCode('LWLRMN').entry?.forms).toContain('21000');
    expect(lookupCode('SRWLMS').entry?.productType).toBe('whole_life');
    expect(lookupCode('NTRC10MN').entry?.currentlySold).toBe(true);
  });
  test('STRC10FN is George-confirmed term, exact code only', () => {
    const e = lookupCode('STRC10FN').entry!;
    expect(e.verification).toBe('verified');
    expect(e.productType).toBe('term');
    expect(e.coverage).toMatchObject({ life: true, accidental: false });
    // a different STRC variant is not confirmed
    const other = lookupCode('STRC10MN');
    expect(other.entry).toBeNull();
    expect(classifyCoverage('STRC10MN').reviewed).toBe(false);
  });
  test('unknown codes stay unknown, with related codes only as a flagged family', () => {
    expect(lookupCode('QQZZ9').match).toBeNull();
    expect(explainCode('QQZZ9')).toBeNull();
    const f = lookupCode('WLEX4FN');
    expect(f.match).toBe('family');
    expect(f.entry).toBeNull();
    expect(f.family?.note).toMatch(/not on AIL's list exactly/);
    expect(familyStem('NTRC10MN')).toBe('TRC10');
    expect(familyStem('WLEXMN')).toBe('WLEX');
  });
  test('search finds by words and by code', () => {
    expect(searchDictionary('10 yr ren conv').some(e => e.productType === 'term')).toBe(true);
    expect(searchDictionary('LWLRMN')[0].code).toBe('LWLRMN');
  });
  test('glossary terms without an AIL source stay unknown', () => {
    const e = lookupCode('NOWOP').entry!;
    expect(e.definition).toBeNull();
    expect(e.verification).toBe('needs_review');
    expect(lookupCode('WOP').entry?.code).toBe('WP');
  });
  test('codes in free text and prompt lines', () => {
    expect(codesIn('policy has LWLRMN and ADB').map(e => e.code)).toEqual(['LWLRMN', 'ADB']);
    expect(dictionaryLines(['STRC10FN', 'QQZZ9'])).toHaveLength(1);
  });
});

describe('coverage classification layer', () => {
  test('reviewed rules only feed calculations', () => {
    expect(calculationKind('STRC10FN')).toBe('term');
    expect(calculationKind('LWLRFS')).toBe('wl');
    expect(calculationKind('RWLRFS')).toBe('wl');
    expect(calculationKind('ADB')).toBe('acc');
    expect(calculationKind('WP')).toBe('none');
    expect(calculationKind('TERM ILL')).toBe('none');
    // documented on the list but not yet reviewed by George: no number from it
    expect(classifyCoverage('TRC10FN')).toMatchObject({ kind: 'term', basis: 'source_exact', reviewed: false });
    expect(calculationKind('TRC10FN')).toBeNull();
    expect(calculationKind('QQZZ9')).toBeNull();
    expect(classifyCoverage('RC20M50').kind).toBeNull(); // cancer: not life
  });
  test('the cross-check with Dispatch finds term and cancer codes main counts as whole life', () => {
    const r = compareWithDispatch(coverageKind);
    expect(r.rows.some(x => x.code === 'TRC10FN' && x.dispatch === 'wl' && x.list === 'term')).toBe(true);
    expect(r.rows.some(x => x.code === 'RC20M50' && x.dispatch === 'wl')).toBe(true);
  });
});

describe('Spotter', () => {
  test('answers a code question from the dictionary', () => {
    const a = dictionaryAnswer('What does STRC10FN stand for?')!;
    expect(a.answer).toMatch(/10-year renewable and convertible term/);
    expect(a.answer).not.toMatch(/George/);
    expect(a.sources[0].title).not.toMatch(/George/);
    expect(dictionaryAnswer('what is LWLRMN')!.answer).toMatch(/Whole life/);
  });
  test('leaves other questions to the normal search', () => {
    expect(dictionaryAnswer('Can a diabetic client qualify for LWLRMN?')).toBeNull();
    expect(dictionaryAnswer('What does QQZZ9 mean?')).toBeNull();
    expect(dictionaryAnswer('how do I handle the spouse objection')).toBeNull();
    expect(dictionaryContext('client has TRC10FN and LWLRMN')).toMatch(/TRC10FN: Term life/);
  });
});
