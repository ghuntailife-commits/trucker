// George's 2026-12-22 approval table. Exact plan codes only, no OCR aliases or family expansion.
// LPU65 describes a premium schedule. It does not indicate current paid-up status.
export const approvedWholeCodes = ['LLPU65MS','LLPU65FS','LPU65MS','MWLEMS','MWLPF','MWLRF','MWLRM','YWLRF','MLPU65M','SRGWL4FN'] as const;
const whole = new Set<string>(approvedWholeCodes);
const term = new Set(['NTRC4FN','NTRC4MN','NTRC10MN','MTRC10Y']);
function approvedLife(code:string) {
  return whole.has(code) ? 'wl' : term.has(code) ? 'term' : null;
}
// Which AIL codes may count in coverage calculations (George, 2026-12-22): kept apart from the dictionary on purpose.
// A definition on AIL's list does not by itself change a total. Only classifications marked reviewed are for
// calculations; the rest are proposals shown for George's review.
//
// Today's POS totals still use src/pos/policy.ts coverageKind (owned by PR #35). compareWithDispatch() shows where that
// rule and AIL's list disagree, so the change can be reviewed before anyone switches the totals over.
import { allEntries, CONFIRMED, CONFIRMED_FAMILIES, lookupCode, plainKey, type DictEntry, type ProductType } from './dictionary';

export type CoverageKind = 'wl' | 'term' | 'acc' | 'none';
/** george = George confirmed it. dispatch_rule = an existing Dispatch rule (riders). source_exact = AIL's list describes
 *  this exact code (proposal until reviewed). unknown = no basis: stays visible and out of totals. */
export type Basis = 'george' | 'george_family' | 'dispatch_rule' | 'source_exact' | 'held' | 'unknown';
export interface Classification { code: string; kind: CoverageKind | null; basis: Basis; reviewed: boolean; why: string }

/** Riders Dispatch already handles (src/pos/policy.ts): accidental, or no death benefit of their own. */
const RIDER_ACC = /^(ADB|ADD|AD&D|AD)$|^ADB/;
const RIDER_NONE = /TERM ILL|^(WP|GIO|PWR|ABR|AIR|CHR|SPR)$/;

/** Off until George reviews it: when true, whole life / term / accidental as AIL's list describes an exact code also
 *  counts in calculations (Proposed, 2026-12-22). */
export const SOURCE_EXACT_APPROVED = false;

// George approved only these page 53 whole-life codes on 2026-12-22. No prefix or OCR matches.
const SENIOR_APPROVED = new Set([
  'SRGWLFN', 'SRGWLFS', 'SRGWLMN', 'SRGWLMS', 'SRGWLUN', 'SRGWLUS',
  'SRWLFN', 'SRWLFNWA', 'SRWLFS', 'SRWLFSWA', 'SRWLMN', 'SRWLMNWA', 'SRWLMS', 'SRWLMSWA',
]);

const KIND_OF: Partial<Record<ProductType, CoverageKind>> = { whole_life: 'wl', term: 'term', accident: 'acc' };

export function classifyCoverage(plan: string): Classification {
  const code = String(plan ?? '').toUpperCase().trim();
  const approved = approvedLife(code);
  if (approved) return { code, kind: approved, basis: 'george', reviewed: true, why: 'Exact code approved by the agency owner on 2026-12-22.' };
  const k = plainKey(code); // literal only: an OCR look-alike (STRC1OFN) is not a confirmed code
  if (RIDER_ACC.test(code)) return { code, kind: 'acc', basis: 'dispatch_rule', reviewed: true, why: 'Accidental benefit (existing Dispatch rule).' };
  if (RIDER_NONE.test(code)) return { code, kind: 'none', basis: 'dispatch_rule', reviewed: true, why: 'Rider with no death benefit of its own (existing Dispatch rule).' };
  const conf = CONFIRMED.find(c => plainKey(c.code) === k);
  if (conf) return { code, kind: 'term', basis: 'george', reviewed: true, why: conf.note };
  const fam = CONFIRMED_FAMILIES.find(f => k.startsWith(f.prefix));
  if (fam) return { code, kind: KIND_OF[fam.productType] ?? null, basis: 'george_family', reviewed: true, why: fam.note };
  const l = lookupCode(code);
  const e = l.entry;
  const held = e && l.match === 'exact' ? HELD.find(h => h.test(e)) : undefined;
  if (held) return { code, kind: null, basis: 'held', reviewed: false, why: held.why };
  if (e && l.match === 'exact' && e.kind === 'plan') {
    const kind = sourceKind(e);
    if (kind) return { code, kind, basis: 'source_exact', reviewed: SOURCE_EXACT_APPROVED || (kind === 'wl' && SENIOR_APPROVED.has(code)), why: `AIL's plan list: ${e.definition ?? e.name ?? e.code}${e.planCodes[0] ? ` (plan code ${e.planCodes[0]})` : ''}.` };
  }
  return { code, kind: null, basis: 'unknown', reviewed: false, why: e ? `On AIL's list as ${e.category.toLowerCase()}; not a whole life, term or accidental line.` : l.family ? l.family.note : 'Not on AIL\'s list and not confirmed.' };
}

/** Codes held out of every proposal until George decides. Select Life (plan series 1 227, WLSL 1 627): form 21000 like
 *  LWLR/RWLR and a "4.5% CV" note, but the list calls it "Select Life", not whole life; only a comment says "WL 100K+". */
const HELD: { test: (e: DictEntry) => boolean; why: string }[] = [
  { test: e => e.seriesCodes.some(c => /^1 (227|627)$/.test(c)) || e.planCodes.some(p => /^1 (227|627) /.test(p)) || e.sources.some(s => /select life/i.test(s.text ?? '')),
    why: 'Select Life (plan series 1 227 / 1 627): the list does not say whole life; held until the agency owner confirms.' },
];

/** Whole life / term / accidental as AIL's list describes an exact code. Riders of a life type count as that type
 *  (a 10-year term rider pays a term death benefit). Conflicting rows or unreadable rows give null. */
function sourceKind(e: DictEntry): CoverageKind | null {
  if (e.conflicts.length || e.verification === 'needs_review') return null;
  const t = KIND_OF[e.productType];
  if (t) return t;
  if (e.productType === 'rider') {
    const words = `${e.name ?? ''} ${e.series ?? ''}`;
    if (/whole\s*life|\bWL\b/i.test(words)) return 'wl';
    if (/term/i.test(words)) return 'term';
  }
  return null;
}

/** The kind to use in totals: only reviewed classifications. Unreviewed and unknown codes return null (left out of
 *  totals and flagged), never a default. */
export function calculationKind(plan: string): CoverageKind | null {
  const c = classifyCoverage(plan);
  return c.reviewed ? c.kind : null;
}

/** Compare a Dispatch classifier (e.g. coverageKind from src/pos/policy.ts) with AIL's list over every listed code. */
export function compareWithDispatch(dispatchKind: (plan: string) => 'wl' | 'term' | 'acc' | null) {
  const rows: { code: string; dispatch: string; list: string; basis: Basis; productType: ProductType }[] = [];
  const counts = { agree: 0, disagree: 0, dispatchCountsListDoesNot: 0, listKnowsDispatchUnclassified: 0, bothUnknown: 0 };
  for (const e of allEntries()) {
    if (e.kind !== 'plan') continue;
    const d = dispatchKind(e.code) ?? 'none';
    const c = classifyCoverage(e.code);
    const lst = c.kind && c.kind !== 'none' ? c.kind : 'none';
    if (d === lst) { counts[lst === 'none' && !c.kind ? 'bothUnknown' : 'agree']++; continue; }
    if (lst === 'none') counts.dispatchCountsListDoesNot++;
    else if (d === 'none') counts.listKnowsDispatchUnclassified++;
    else counts.disagree++;
    rows.push({ code: e.code, dispatch: d, list: c.kind ?? 'unknown', basis: c.basis, productType: e.productType });
  }
  return { counts, rows };
}
