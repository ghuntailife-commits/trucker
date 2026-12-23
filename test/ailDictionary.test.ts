import { describe, expect, test } from 'vitest';
import { allEntries, rejoin, codeKey, dictionaryStats, explainCode, familyStem, lookupCode, productFrom, searchDictionary, dictionaryLines, codesIn } from '../src/ail/dictionary';
import { calculationKind, classifyCoverage, compareWithDispatch } from '../src/ail/coverage';
import { dictionaryAnswer, dictionaryContext } from '../src/ail/spotter';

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
    expect(l.match).toBe('ocr');
    expect(lookupCode('rc20m50').match).toBe('exact');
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
  test('the cross-check reports codes a Dispatch classifier counts differently', () => {
    // fixed baseline: main f3740d8 counted TRC10FN and RC20M50 as whole life (any unknown code defaulted to wl).
    // A fixture, not the live classifier, so this test does not change when #35 fixes the live rule.
    const r = compareWithDispatch(code => (['TRC10FN', 'RC20M50'].includes(code) ? 'wl' : null));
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

describe('review fixes (Codex cross-review, 2026-12-22)', () => {
  test('an OCR look-alike of a confirmed code is not confirmed', () => {
    expect(lookupCode('STRC1OFN').match).toBe('ocr');
    expect(classifyCoverage('STRC1OFN').basis).not.toBe('george');
    expect(calculationKind('STRC1OFN')).toBeNull();
    expect(explainCode('STRC1OFN')?.status).toBe('ocr');
    expect(dictionaryLines(['STRC1OFN'])[0]).toMatch(/NOT an exact match/);
  });
  test('Select Life is held, never whole life from the WL 100K+ comment', () => {
    for (const c of ['WLSMS', 'WLSMN', 'RWLSMS', 'RWLSFS', 'WLSFN']) {
      const k = classifyCoverage(c);
      expect(k.kind, c).toBeNull();
      expect(k.basis, c).toBe('held');
    }
    expect(lookupCode('WLSMS').entry?.productType).toBe('unknown');
    expect(lookupCode('WLSMS').entry?.notes.join(' ')).toMatch(/Select Life/);
    // a WLS code the list itself calls whole life is not Select Life
    expect(lookupCode('WLS18M').entry?.productType).toBe('whole_life');
  });
  test('Spotter reads codes typed in lower case', () => {
    expect(dictionaryAnswer('what does strc10fn mean')!.answer).toMatch(/renewable and convertible/);
    expect(dictionaryAnswer('what does lwlrmn stand for')!.answer).toMatch(/Whole life/);
    expect(dictionaryAnswer('is LWLRMN whole life?')!.codes).toEqual(['LWLRMN']);
  });
});

describe('second review (2026-12-22 PM)', () => {
  test('RWLSMN: its plan code is scanned as "1 2.2.1 25" inside the Select Life series, so it is held', () => {
    const e = lookupCode('RWLSMN').entry!;
    expect(e.planCodes).toContain('1 2.2.1 25'); // kept as printed, never repaired
    expect(e.seriesCodes).toEqual(['1 227']);
    expect(classifyCoverage('RWLSMN')).toMatchObject({ kind: null, basis: 'held' });
  });
  test('WLSPL: "whol e Life Male Sngl Prm" reads as single-premium whole life (not Select Life)', () => {
    expect(rejoin('whol e Life')).toBe('whole Life');
    const e = lookupCode('WLSPL').entry!;
    expect(e.productType).toBe('whole_life');
    expect(e.seriesCodes).toEqual(['1 625']);
    expect(classifyCoverage('WLSPL')).toMatchObject({ kind: 'wl', basis: 'source_exact', reviewed: false });
    expect(calculationKind('WLSPL')).toBeNull();
  });
  test('agentDescription: short, from the source words only, never approval notes', () => {
    expect(lookupCode('STRC10FN').entry!.agentDescription).toBe('10-year renewable and convertible term life insurance.');
    expect(lookupCode('TRC10FN').entry!.agentDescription).toBe('10-year renewable and convertible term life · female, non-smoker');
    expect(lookupCode('TC20FN').entry!.agentDescription).toMatch(/^20-year level term life/);
    expect(lookupCode('WLSPL').entry!.agentDescription).toMatch(/^Single-premium whole life/);
    expect(lookupCode('WLSMS').entry!.agentDescription).toMatch(/^Select Life plan \(coverage type not confirmed\)/);
    expect(lookupCode('TL10').entry!.agentDescription).toBeNull(); // conflicting rows
    expect(lookupCode('NOWOP').entry!.agentDescription).toBeNull(); // no AIL source
    for (const e of allEntries()) if (e.agentDescription) expect(e.agentDescription, e.code).not.toMatch(/George|Dispatch|approv|source|list/i);
  });
});

test('nothing agents can see names George or points at code files', () => {
  for (const e of allEntries()) {
    const seen = [e.name, e.definition, e.agentDescription, ...e.notes, ...e.conflicts, ...e.sources.flatMap(x => [x.doc, x.text]), explainCode(e.code)?.meaning, explainCode(e.code)?.cite, classifyCoverage(e.code).why].filter(Boolean).join(' | ');
    expect(seen, e.code).not.toMatch(/George|src\/|\.ts\b/);
  }
});

describe('confirmed families', () => {
  test('verifies listed LWLR and RWLR codes the list also calls whole life, and nothing else', async () => {
    const { lookupCode, allEntries } = await import('../src/ail/dictionary');
    expect(lookupCode('LWLRFN').entry?.verification).toBe('verified');
    expect(lookupCode('RWLRMS').entry?.verification).toBe('verified');
    for (const e of allEntries().filter(e => e.verification === 'verified'))
      expect(e.code === 'STRC10FN' || (/^(LWLR|RWLR)/.test(e.key) && e.productType === 'whole_life' && !e.conflicts.length)).toBe(true);
    expect(lookupCode('RWLSMN').entry?.verification).not.toBe('verified');
  });
});

describe('senior graded wording', () => {
  test('keeps "graded" on senior graded whole life codes the list marks graded, and only there', async () => {
    const { lookupCode } = await import('../src/ail/dictionary');
    for (const code of ['SRGWLFN', 'SRGWLMS', 'SRGWLUN']) expect(lookupCode(code).entry?.agentDescription).toMatch(/^Senior graded whole life/);
    // the list's own row for SRWLFN reads "senior Graded WL F NS"
    expect(lookupCode('SRWLFN').entry?.agentDescription).toMatch(/^Senior graded whole life/);
    for (const code of ['SRWLMSWA', 'SRWLMS']) expect(lookupCode(code).entry?.agentDescription).toMatch(/^Senior whole life/);
  });
});

test('ARC meanings are shared with Spotter and keep variant warnings',()=>{
  expect(dictionaryAnswer('LLPU65MS')?.answer).toContain('male smoker');
  expect(dictionaryAnswer('what does LLPU65MS mean?')?.sources[0].title).toContain('1 223 30');
  expect(dictionaryContext('Can a client buy WA70M?')).toContain('Worksite accidental');
  expect(dictionaryAnswer('Explain SRWL3FN')?.answer).toContain('Variation unconfirmed');
  expect(dictionaryAnswer('Explain INC AEJ')?.answer).toContain('No confirmed');
  expect(dictionaryAnswer('Can this client qualify for LLPU65MS?')).toBeNull();
});

test('Spotter flags incomplete source rows in direct and contextual responses',()=>{
 for(const code of ['MLPU65M','LPU80','WA70M','B2000']){
   expect(dictionaryAnswer(code)?.answer).toContain('Check form');
   expect(dictionaryContext(code)).toContain('Check form');
 }
 expect(dictionaryAnswer('B2000')?.sources[0].title).toContain('no AIL list row');
});
