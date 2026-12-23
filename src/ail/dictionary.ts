// AIL policy dictionary (George, 2026-12-22): one typed, searchable source for what American Income Life's plan codes
// and policy words mean, for POS policy pages, Impact imports, AI policy briefs, Spotter and future training tools.
//
// Definitions only. This file never changes a coverage total: src/ail/coverage.ts is the separate, reviewed layer that
// says which codes may count in calculations. Unknown codes stay visible as unknown; nothing is guessed.
//
// Sources:
//  - data/planRows.json: AIL's plan abbreviation list (ATWORK.TXT, 129 pages, "AIL Abbreviation List Searchable" PDF
//    George sent 2026-12-22), extracted by scripts/ail-dictionary/extract.mjs. The PDF is OCR text flowed into
//    paragraphs, so every row carries how cleanly it was read (parse) and its page. The PDF itself is not in Git.
//  - glossary.ts: words that are not plan codes (riders Impact prints, abbreviations used inside the list), each with
//    its own source and status.
import planData from './data/planRows.json';
import { GLOSSARY, type GlossaryTerm } from './glossary';

/** How a row of the plan list was read. clean = plan code, abbreviation, form, description and YES/NO all in order.
 *  partial = in order but the YES/NO or the end of the row is unclear. side-by-side / stacked = several rows printed
 *  together; abbreviation paired with its plan code by position. stacked-unbalanced = the counts did not match, so the
 *  pairing may be off. short-only / code-only = only one of the two was readable. */
export type RowParse = 'clean' | 'partial' | 'side-by-side' | 'stacked' | 'stacked-unbalanced' | 'short-only' | 'code-only';
export interface PlanRow {
  planCode?: string; short?: string; page: number; form?: string; description?: string;
  currently?: 'YES' | 'NO'; comments?: string; raw?: string; parse: RowParse;
}
const PLAN_ROWS = (planData as unknown as { rows: PlanRow[] }).rows;
export const PLAN_SOURCE = 'AIL plan abbreviation list (ATWORK.TXT)';
export const PLAN_PAGES = (planData as unknown as { pagesRead: number }).pagesRead;

export type ProductType = 'whole_life' | 'term' | 'endowment' | 'retirement_income' | 'annuity' | 'paid_up' | 'funeral'
  | 'cancer' | 'hospital' | 'medicare_supplement' | 'accident' | 'disability' | 'dental' | 'rider' | 'other' | 'unknown';
export type Category = 'Whole life' | 'Term' | 'Endowment' | 'Retirement income' | 'Annuity' | 'Paid-up' | 'Funeral'
  | 'Cancer' | 'Hospital' | 'Medicare supplement' | 'Accidental death & dismemberment' | 'Disability income' | 'Dental'
  | 'Riders and supplemental benefits' | 'Other' | 'Unknown';
/** verified = George confirmed it. documented = the list's own row says it, read cleanly. extracted = on the list but
 *  the row was not read cleanly or the type comes from the row's series heading. needs_review = little more than the
 *  code itself could be read. */
export type Verification = 'verified' | 'documented' | 'extracted' | 'needs_review';

export interface DictSource { doc: string; page: number | null; planCode?: string; text?: string; parse?: RowParse | 'glossary' | 'george' }

export interface DictEntry {
  /** As printed in the source (or as Impact shows it). Never rewritten. */
  code: string;
  /** Lookup key: upper case, no spaces or punctuation, OCR letter O after a digit read as zero. */
  key: string;
  kind: 'plan' | 'term';
  /** Full name as written in the source, e.g. "10 Yr Ren/Conv Male NS". null when the source gives none. */
  name: string | null;
  /** Plain-English meaning built only from the source's words. */
  definition: string | null;
  category: Category;
  subcategory: string | null;
  productType: ProductType;
  /** Other spellings that point here: OCR misreads, Impact spellings. */
  aliases: string[];
  /** AIL plan codes ("5 230 45") and policy forms ("61000") the code appears with. */
  planCodes: string[];
  forms: string[];
  /** The plan-code series heading the row belongs to, e.g. "10 Yr Ren/Conv" for 5 230 xx. */
  series: string | null;
  /** Plan-code series (first two parts, "1 227") the code's rows sit in, including rows whose own plan code was
   *  unreadable and take the series of the row before them. */
  seriesCodes: string[];
  /** Short plain-English line for agents on a call, built only from the source's words (product, term length, pay
   *  period, sex, tobacco). null when the source gives too little. Source wording stays in name/sources. */
  agentDescription: string | null;
  /** Variant read from the row: sex, tobacco, state version. Only what the row itself says. */
  variant: { sex: 'male' | 'female' | 'unisex' | null; tobacco: 'smoker' | 'non-smoker' | null; state: string | null };
  /** YES = the list marks it currently sold, NO = not sold now, null = unreadable or mixed. */
  currentlySold: boolean | null;
  coverage: {
    /** Pays a death benefit on the life insured (whole life, term, endowment...). null = the source does not say. */
    life: boolean | null;
    /** Accidental death / dismemberment benefit. */
    accidental: boolean | null;
    /** A rider or supplemental benefit attached to a base policy. */
    rider: boolean | null;
    /** A restriction or policy condition (rated, exclusion, limited benefit). */
    restriction: boolean | null;
  };
  limitations: string | null;
  sources: DictSource[];
  verification: Verification;
  /** Different meanings found for the same code. */
  conflicts: string[];
  notes: string[];
  printedComments?: string[];
}

// ---- normalising ------------------------------------------------------------------------------------------------

/** "ltlr mn", "LTLR-MN", "LTLRMN " → "LTLRMN". OCR: "RC2OM5O" → "RC20M50" (letter O right after a digit is a zero). */
/** Same as codeKey without the OCR repair: what was literally typed or printed. */
export const plainKey = (s: string) => String(s ?? '').toUpperCase().replace(/[\s._/\\,;:()'"-]+/g, '');
export function codeKey(s: string): string {
  let k = String(s ?? '').toUpperCase().replace(/[\s._/\\,;:()'"-]+/g, '');
  for (let i = 0; i < 3; i++) k = k.replace(/(\d)O/g, '$10').replace(/(\d)L(?=\d)/g, '$11');
  return k;
}

// ---- reading the list -------------------------------------------------------------------------------------------

const has = (s: string | null | undefined, re: RegExp) => !!s && re.test(s);
// "REF TERM ENTRY" / "REFERENCE TERM ENTRY" in the cancer and hospital rows is a cross reference, not term insurance.
const scrub = (s: string) => s.replace(/\(?REF(ERENCE)?\s+TERM\s+ENTRY[^)]*\)?/gi, ' ');

/** The product a description names, from its own words only. */
// The scan splits words ("whol e Life", "Di sabi1ity", "Uni sex", "Li mi ted"): rejoin the words the types depend on.
const SPLIT_WORDS = ['whole', 'disability', 'hospital', 'unisex', 'limited', 'elimination', 'accident', 'dismemberment', 'endowment', 'annuity', 'renewable', 'premium', 'funeral'];
const SPLIT_RE = SPLIT_WORDS.map(w => [new RegExp(`\\b${w.split('').map(ch => (ch === 'i' || ch === 'l' ? '[il1]' : ch)).join(' ?')}\\b`, 'gi'), w] as const);
export const rejoin = (t: string) => SPLIT_RE.reduce((acc, [re, w]) => acc.replace(re, w), t);

export function productFrom(text: string | null | undefined): ProductType {
  const t = rejoin(scrub(text ?? ''));
  if (!t.trim()) return 'unknown';
  if (/\brider\b|\brdr\b/i.test(t)) return 'rider';
  if (/medicare/i.test(t)) return 'medicare_supplement';
  if (/cancer/i.test(t)) return 'cancer';
  // ACCIDENT HOSPITAL (form A71000) pays a daily hospital benefit; its AD&D is a separate line (agency owner, 2026-12-22)
  if (/accident\s*hos/i.test(t) && !/AD&D|death|dismem/i.test(t)) return 'hospital';
  if (/acc(ident(al)?)?\.?\s*death|AD&D|dismem|\bA\s*D\s*&\s*D\b|accident/i.test(t)) return 'accident';
  if (/disab|elimination|\bsick\b/i.test(t)) return 'disability';
  if (/dental/i.test(t)) return 'dental';
  if (/hosp|hospital|indemnity/i.test(t)) return 'hospital';
  if (/annuit/i.test(t)) return 'annuity';
  if (/ret(irement)?\.?\s*income/i.test(t)) return 'retirement_income';
  if (/endow/i.test(t)) return 'endowment';
  if (/funeral/i.test(t)) return 'funeral';
  if (/whole\s*life|\bWL\b|\bpay\s+life\b|\bwhole\b/i.test(t)) return 'whole_life';
  if (/\bterm\b|ren\s*\/\s*con|\b\d+\s*yr\.?\s+level\b|renewable|annual(ly)?\s+renew|\bdec(reasing)?\b.*\bterm\b|\bART\b/i.test(t)) return 'term';
  if (/paid[\s-]*up|\bpd[\s-]*up\b/i.test(t)) return 'paid_up';
  return 'unknown';
}

const CATEGORY: Record<ProductType, Category> = {
  whole_life: 'Whole life', term: 'Term', endowment: 'Endowment', retirement_income: 'Retirement income', annuity: 'Annuity',
  paid_up: 'Paid-up', funeral: 'Funeral', cancer: 'Cancer', hospital: 'Hospital', medicare_supplement: 'Medicare supplement',
  accident: 'Accidental death & dismemberment', disability: 'Disability income', dental: 'Dental', rider: 'Riders and supplemental benefits',
  other: 'Other', unknown: 'Unknown',
};

function variantOf(text: string): DictEntry['variant'] {
  const sex = /\bunisex\b|\buni\s*sex\b/i.test(text) ? 'unisex' : /\bfem(ale)?\b|\bF\s+(SM|NS)\b|-F\b/i.test(text) ? 'female' : /\bmale\b|\bM\s+(SM|NS)\b|-M\b/i.test(text) ? 'male' : null;
  const tobacco = /non[\s-]*sm|\bNS\b|no[\s-]*smo/i.test(text) ? 'non-smoker' : /smoker|\bSM\b|\bsmo\b/i.test(text) ? 'smoker' : null;
  const st = text.match(/\b(MT|WA|NZ|PA|MN|TX|FL|MI|CA|NY|VA|KS|AR|CT|OR|GA|IL|MO)\b(?=\s|$)/);
  return { sex, tobacco, state: st ? st[1] : null };
}

/** One variant for a code printed on several rows: a field the rows disagree on (male on one, female on another) is null. */
function mergeVariants(vs: DictEntry['variant'][]): DictEntry['variant'] {
  const one = <K extends keyof DictEntry['variant']>(k: K) => { const set = new Set(vs.map(v => v[k]).filter(x => x != null)); return set.size === 1 ? [...set][0] as DictEntry['variant'][K] : null; };
  return { sex: one('sex'), tobacco: one('tobacco'), state: one('state') };
}

/** Rows grouped by series (first two parts of the plan code: "5 230"), in document order. */
function seriesHeads(rows: PlanRow[]): Map<string, string> {
  const heads = new Map<string, string>();
  for (const r of rows) {
    if (!r.planCode || !r.description || !/^\S \d{3} \d{2}$/.test(r.planCode)) continue;
    const s = r.planCode.slice(0, 5);
    if (heads.has(s)) continue;
    if (productFrom(r.description) !== 'unknown') heads.set(s, r.description.replace(/\s+/g, ' ').trim());
  }
  return heads;
}

interface Built { byKey: Map<string, DictEntry>; entries: DictEntry[]; stats: DictStats }
export interface DictStats {
  pagesReviewed: number; planRows: number; abbreviationsExtracted: number; uniqueEntries: number; planEntries: number; glossaryEntries: number;
  duplicatesConsolidated: number; conflicting: number; byVerification: Record<Verification, number>; byParse: Record<string, number>;
  unverifiedProductTypes: number;
}

let built: Built | null = null;

function build(): Built {
  const heads = seriesHeads(PLAN_ROWS);
  const byKey = new Map<string, DictEntry>();
  const groups = new Map<string, PlanRow[]>();
  let lastSeries: string | null = null;
  const seriesOfRow = new Map<PlanRow, string | null>();
  for (const r of PLAN_ROWS) {
    // a plan code scanned cleanly ("5 230 45") names its series; an unreadable one ("1 2.2.1 25") or none takes the
    // series of the row before it
    const clean = !!r.planCode && /^\S \d{3} \d{2}$/.test(r.planCode);
    if (clean) lastSeries = r.planCode!.slice(0, 5);
    seriesOfRow.set(r, clean ? r.planCode!.slice(0, 5) : lastSeries);
    if (!r.short) continue;
    const k = codeKey(r.short);
    if (!k) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  let abbreviations = 0, dupes = 0;
  for (const [key, rows] of groups) {
    abbreviations += rows.length;
    dupes += rows.length - 1;
    const printed = [...new Set(rows.map(r => r.short!))];
    const code = printed.find(p => codeKey(p) === p) ?? key;
    const series = rows.map(r => seriesOfRow.get(r)).find(s => s && heads.has(s)) ?? null;
    const seriesName = series ? heads.get(series)! : null;
    const own = rows.map(r => (r.description ?? '').trim()).filter(Boolean);
    const ownType = own.map(productFrom).find(t => t !== 'unknown') ?? 'unknown';
    const seriesType = productFrom(seriesName);
    // The comment column is never used for the type (George, 2026-12-22: Select Life is not whole life just because a
    // comment says "WL 100K+").
    const productType: ProductType = ownType !== 'unknown' ? ownType : seriesType;
    // a rider form (R1400, L227...) or "Rider" in the comments makes a term/whole life row a rider of that kind
    const isRider = (r: PlanRow) => /\brider\b|\brdr\b/i.test(`${r.description ?? ''} ${r.comments ?? ''}`);
    const riderRow = rows.every(isRider);
    const someRider = !riderRow && rows.some(isRider);
    const conflicts: string[] = [];
    const types = new Set(own.map(productFrom).filter(t => t !== 'unknown'));
    if (types.size > 1) conflicts.push(`Rows describe it as ${[...types].join(' and ')}.`);
    const curr = new Set(rows.map(r => r.currently).filter(Boolean));
    const clean = rows.some(r => r.parse === 'clean');
    const name = (rows.find(r => r.parse === 'clean' && r.description)?.description ?? own[0] ?? '').replace(/\s+/g, ' ').trim().slice(0, 90) || null;
    const fullText = `${own.join(' ')} ${rows.map(r => r.comments ?? '').join(' ')}`;
    const notes: string[] = [];
    if (ownType === 'unknown' && seriesType !== 'unknown') notes.push(`Type taken from its series heading "${seriesName}" (plan code ${series} xx), not from its own row.`);
    if (rows.some(r => /select life/i.test(r.description ?? '')) || rows.some(r => /^1 (227|627)$/.test(seriesOfRow.get(r) ?? ''))) notes.push('Select Life series: the list does not call it whole life (only a comment says "WL 100K+"). Held until the agency owner confirms.');
    if (rows.some(r => r.form === '21000')) notes.push('Policy form 21000: the form confirmed by the agency owner for LWLR/RWLR whole life (form alone does not prove the product).');
    if (someRider) notes.push('Listed both as a base plan and as a rider version (different plan codes and forms).');
    if (rows.some(r => r.parse === 'stacked-unbalanced')) notes.push('Some rows were printed stacked and their counts did not match: the plan code pairing may be off. Check the page.');
    if (printed.some(p => codeKey(p) !== p.toUpperCase().replace(/[\s._/\\,;:()'"-]+/g, ''))) notes.push('The scan shows a letter O or l where a digit belongs; both spellings find this entry.');
    const life = productType === 'whole_life' || productType === 'term' || productType === 'endowment' || productType === 'funeral' ? true
      : ['cancer', 'hospital', 'medicare_supplement', 'disability', 'dental', 'accident', 'annuity'].includes(productType) ? false : null;
    const entry: DictEntry = {
      code, key, kind: 'plan', name,
      definition: describe(productType, seriesName, name, riderRow),
      category: CATEGORY[productType], subcategory: riderRow && productType !== 'rider' ? 'Rider' : (seriesName && seriesName !== name ? seriesName : null),
      productType, aliases: printed.filter(p => p !== code),
      planCodes: [...new Set(rows.map(r => r.planCode).filter((x): x is string => !!x))],
      forms: [...new Set(rows.map(r => r.form).filter((x): x is string => !!x))],
      series: seriesName, variant: mergeVariants(rows.map(r => variantOf(rejoin(`${r.description ?? ''} ${r.comments ?? ''}`)))),
      seriesCodes: [...new Set(rows.map(r => seriesOfRow.get(r)).filter((x): x is string => !!x))],
      agentDescription: null,
      currentlySold: curr.size === 1 ? curr.has('YES') : null,
      coverage: { life, accidental: productType === 'accident' ? true : life === null ? null : false, rider: riderRow || productType === 'rider' ? true : null, restriction: null },
      limitations: null,
      sources: rows.map(r => ({ doc: PLAN_SOURCE, page: r.page, ...(r.planCode ? { planCode: r.planCode } : {}), text: r.raw ?? [r.planCode, r.short, r.form, r.description, r.currently, r.comments].filter(Boolean).join(' '), parse: r.parse })),
      verification: clean && ownType !== 'unknown' ? 'documented' : clean || productType !== 'unknown' ? 'extracted' : 'needs_review',
      conflicts, notes,
      printedComments: [...new Set(rows.flatMap(r=>r.comments?[r.comments]:[]))],
    };
    byKey.set(key, entry);
  }
  for (const e of byKey.values()) e.agentDescription = agentLine(e);
  const planEntries = byKey.size;
  // a "code" read only from a run-together line (no plan code, no clean row) yields to a glossary term or alias: AD&D was one
  const junk = (e: DictEntry) => e.kind === 'plan' && !e.planCodes.length && e.sources.every(x => x.parse === 'short-only' || x.parse === 'code-only');
  for (const g of GLOSSARY) {
    const e = fromGlossary(g);
    const prior = byKey.get(e.key);
    if (prior && junk(prior)) byKey.delete(e.key);
    else if (prior) { prior.notes.push(`Also in the glossary: ${g.definition ?? 'meaning not confirmed'}`); continue; }
    byKey.set(e.key, e);
    for (const a of g.aliases ?? []) if (!byKey.has(codeKey(a))) aliasKeys.set(codeKey(a), e.key);
  }
  for (const e of [...byKey.values()]) for (const a of e.aliases) { const k = codeKey(a); const other = byKey.get(k); if (k !== e.key && other && junk(other) && other.sources[0]?.parse !== 'glossary' && e.sources[0]?.parse === 'glossary') byKey.delete(k); }
  for (const e of byKey.values()) for (const a of e.aliases) { const k = codeKey(a); if (k !== e.key && !byKey.has(k)) aliasKeys.set(k, e.key); }
  for (const e of byKey.values()) if (isAccidentHospital(e)) e.notes.unshift(ACCIDENT_HOSPITAL_NOTE);
  // George's confirmations ride on top of whatever the list says
  for (const c of CONFIRMED) {
    const e = byKey.get(codeKey(c.code));
    if (e && e.verification !== 'verified') { e.verification = 'verified'; e.notes.unshift(c.note); e.sources.unshift({ doc: 'Dispatch business rule (confirmed by the agency owner)', page: null, parse: 'george', text: c.note }); }
  }
  // Confirmed families (LWLR, RWLR): a listed code in the family is verified only when the list itself agrees on the type
  for (const f of CONFIRMED_FAMILIES) for (const e of byKey.values()) {
    if (!e.key.startsWith(f.prefix) || e.productType !== f.productType || e.conflicts.length || e.verification === 'verified') continue;
    e.verification = 'verified'; e.notes.unshift(f.note);
    e.sources.unshift({ doc: 'Dispatch business rule (confirmed by the agency owner)', page: null, parse: 'george', text: f.note });
  }
  const entries = [...byKey.values()];
  const byVerification = { verified: 0, documented: 0, extracted: 0, needs_review: 0 } as Record<Verification, number>;
  for (const e of entries) byVerification[e.verification]++;
  const byParse: Record<string, number> = {};
  for (const r of PLAN_ROWS) byParse[r.parse] = (byParse[r.parse] ?? 0) + 1;
  return {
    byKey, entries, stats: {
      pagesReviewed: PLAN_PAGES, planRows: PLAN_ROWS.length, abbreviationsExtracted: abbreviations, uniqueEntries: entries.length,
      planEntries, glossaryEntries: entries.length - planEntries, duplicatesConsolidated: dupes,
      conflicting: entries.filter(e => e.conflicts.length).length, byVerification, byParse,
      unverifiedProductTypes: entries.filter(e => e.kind === 'plan' && e.verification !== 'verified' && e.verification !== 'documented').length,
    },
  };
}
const aliasKeys = new Map<string, string>();

function describe(t: ProductType, series: string | null, name: string | null, rider: boolean): string | null {
  const what: Partial<Record<ProductType, string>> = {
    whole_life: 'Whole life insurance', term: 'Term life insurance', endowment: 'Endowment life insurance', retirement_income: 'Retirement income plan',
    annuity: 'Annuity', paid_up: 'Paid-up life insurance', funeral: 'Funeral (final expense) plan', cancer: 'Cancer policy', hospital: 'Hospital indemnity / health policy',
    medicare_supplement: 'Medicare supplement policy', accident: 'Accidental death and dismemberment coverage', disability: 'Disability income policy', dental: 'Dental policy',
    rider: 'Rider (added to a base policy)',
  };
  const base = what[t];
  if (!base && !name) return null;
  const head = series && series !== name ? `Series heading: "${series}". ` : '';
  return `${base ?? 'AIL plan'}${rider && t !== 'rider' ? ' (rider version)' : ''}. ${head}${name ? `This code: "${name}".` : ''}`.trim();
}

/** "10-year renewable and convertible term life · female, non-smoker". Only the source's own words; null if too thin.
 *  Select Life gets its name only (its coverage type is held for George). */
export function agentLine(e: DictEntry): string | null {
  if (e.kind !== 'plan') return e.agentDescription;
  if (e.conflicts.length || e.verification === 'needs_review') return null;
  const words = rejoin(`${e.series ?? ''} ${e.name ?? ''}`);
  let what: string | null = null;
  if (e.seriesCodes.some(c => /^1 (227|627)$/.test(c)) || /select life/i.test(words)) what = 'Select Life plan (coverage type not confirmed)';
  else switch (e.productType) {
    case 'term': {
      const rc = words.match(/(\d+)\s*-?\s*y(?:ea)?r\.?\s*(?:term\s*)?ren(?:ewable)?\s*\/?\s*con/i);
      const lvl = words.match(/(\d+)\s*y(?:ea)?r\.?\s*level/i);
      const to = words.match(/term to (?:age\s*)?(\d{2,3})/i);
      what = rc ? `${rc[1]}-year renewable and convertible term life` : lvl ? `${lvl[1]}-year level term life` : to ? `Term life to age ${to[1]}`
        : /annual(ly)?\s*renew/i.test(words) ? 'Annually renewable term life' : 'Term life insurance';
      break;
    }
    case 'hospital': {
      if (isAccidentHospital(e)) { what = 'Accident hospital policy. The coverage on its line is the daily hospital benefit, not a death benefit; its AD&D line is included in the premium'; break; }
      what = 'Hospital indemnity policy';
      break;
    }
    case 'whole_life': {
      const pay = words.match(/(\d+)\s*pay/i);
      what = /sngl\s*pr|single\s*prem/i.test(words) ? 'Single-premium whole life' : /senior/i.test(words) ? (/grade?d/i.test(words) ? 'Senior graded whole life' : 'Senior whole life')
        : pay ? `${pay[1]}-pay whole life` : 'Whole life insurance';
      break;
    }
    case 'unknown': case 'other': return null;
    default: what = { endowment: 'Endowment life insurance', retirement_income: 'Retirement income plan', annuity: 'Annuity', paid_up: 'Paid-up life insurance',
      funeral: 'Funeral (final expense) plan', cancer: 'Cancer policy', hospital: 'Hospital indemnity policy', medicare_supplement: 'Medicare supplement',
      accident: 'Accidental death & dismemberment', disability: 'Disability income', dental: 'Dental policy', rider: 'Rider on a base policy' }[e.productType] ?? null;
  }
  if (!what) return null;
  const v = [e.variant.sex, e.variant.tobacco].filter(Boolean).join(', ');
  const rider = e.coverage.rider && e.productType !== 'rider' ? ' (rider)' : '';
  return `${what}${rider}${v ? ` · ${v}` : ''}`;
}

function fromGlossary(g: GlossaryTerm): DictEntry {
  return {
    code: g.term, key: codeKey(g.term), kind: 'term', name: g.name, definition: g.definition, category: g.category as Category,
    subcategory: g.subcategory ?? null, productType: g.productType ?? 'other', aliases: g.aliases ?? [], planCodes: [], forms: [],
    series: null, seriesCodes: [], agentDescription: g.agentDescription ?? null, variant: { sex: null, tobacco: null, state: null }, currentlySold: null,
    coverage: { life: g.life ?? null, accidental: g.accidental ?? null, rider: g.rider ?? null, restriction: g.restriction ?? null },
    limitations: g.limitations ?? null, sources: g.sources.map(s => ({ ...s, parse: 'glossary' as const })),
    verification: g.verification, conflicts: [], notes: g.notes ?? [],
  };
}

/** Codes George confirmed himself. */
export const CONFIRMED: { code: string; note: string }[] = [
  { code: 'STRC10FN', note: 'Confirmed by the agency owner (2026-12-22): STRC10FN is 10-year renewable and convertible term insurance. Counts as term and as life coverage, never whole life or accidental. Exact code only.' },
];
/** Families George confirmed: every code that starts with the prefix. */
/** AIL's A71000 accident hospital plans (the form the agency owner described). Other "ACCIDENT HOSPITAL" rows stay hospital indemnity, unconfirmed. */
export const isAccidentHospital = (e: Pick<DictEntry, 'productType' | 'forms' | 'definition' | 'sources'>) => e.productType === 'hospital'
  && e.forms.some(f => /^A71[0O]{3}$/i.test(f));
export const ACCIDENT_HOSPITAL_NOTE = 'Agency owner (2026-12-22): on an A71000 accident hospital policy the plan line\'s coverage is the daily hospital benefit ($100 a day per unit) and the AD&D line ($10,000 per unit) is a standard benefit included in the same premium, so it shows $0.00. Benefits reduce to half at age 65 for the same premium.';
export const CONFIRMED_FAMILIES: { prefix: string; productType: ProductType; note: string }[] = [
  { prefix: 'LWLR', productType: 'whole_life', note: 'Confirmed by the agency owner (2026-12-22): LWLR plans are whole life, policy form 21000, 4.5% cash value, $1,000-$15,099 face ages 0-17 / $1,000-$30,099 ages 18+.' },
  { prefix: 'RWLR', productType: 'whole_life', note: 'Confirmed by the agency owner (2026-12-22): RWLR plans are whole life, policy form 21000, 4.5% cash value, $1,000-$15,099 face ages 0-17 / $1,000-$30,099 ages 18+.' },
];

const get = () => (built ??= build());

// ---- lookups ----------------------------------------------------------------------------------------------------

/** exact = the code as typed is a listed code. ocr = it only matches after reading a letter O/l as a digit (a misread,
 *  never used for calculations). */
export type MatchKind = 'exact' | 'ocr' | 'alias' | 'confirmed_family' | 'family';
export interface Lookup {
  /** What was asked, untouched. */
  input: string;
  match: MatchKind | null;
  entry: DictEntry | null;
  /** For family matches: the listed codes that share the stem. Never treated as the same product. */
  family?: { stem: string; members: DictEntry[]; productTypes: ProductType[]; note: string };
}

/** Exact first, then OCR/alias spellings, then a family George confirmed, then (flagged) codes sharing the same stem. */
export function lookupCode(input: string): Lookup {
  const { byKey } = get();
  const k = codeKey(input);
  if (!k) return { input, match: null, entry: null };
  const exact = byKey.get(k);
  if (exact) return { input, match: plainKey(input) === k ? 'exact' : 'ocr', entry: exact };
  const al = aliasKeys.get(k);
  if (al && byKey.get(al)) return { input, match: 'alias', entry: byKey.get(al)! };
  const fam = CONFIRMED_FAMILIES.find(f => k.startsWith(f.prefix));
  if (fam) {
    const members = get().entries.filter(e => e.key.startsWith(fam.prefix));
    return { input, match: 'confirmed_family', entry: null, family: { stem: fam.prefix, members, productTypes: [fam.productType], note: fam.note } };
  }
  for (const [stem, of] of [[familyStem(k), familyStem], [looseStem(k), looseStem]] as const) {
    if (!stem || stem.length < 3) continue;
    const members = get().entries.filter(e => e.kind === 'plan' && of(e.key) === stem);
    if (members.length) {
      const types = [...new Set(members.map(m => m.productType))];
      return { input, match: 'family', entry: null, family: { stem, members, productTypes: types,
        note: `${input} is not on AIL's list exactly. ${members.length} listed code${members.length === 1 ? '' : 's'} share the stem ${stem} (${types.join(', ')}). A similar code is not proof of the same product: confirm before relying on it.` } };
    }
  }
  return { input, match: null, entry: null };
}

/** The product stem: drop one leading variant letter (L M N R S X Y Z K W) and the trailing sex/tobacco/state marks.
 *  "STRC10FN" → "TRC10", "NTRC10MN" → "TRC10", "LTLRMN" → "TLR". Used only to show related codes, never to classify. */
export function familyStem(key: string): string | null {
  let s = key.replace(/(WA|MT|CD|CR|NZ)$/, '').replace(/[MFU][SN]$/, '').replace(/[MFU]$/, '');
  // one leading variant letter, but not the W of WL (whole life) or the T of a term stem
  if (/^[LMNRSXYZK](?=[A-Z])/.test(s) && s.length > 3) s = s.slice(1);
  return s.length >= 2 ? s : null;
}
/** Looser stem for codes not on the list: also drops trailing digits ("WLEX4" → "WLEX"). */
const looseStem = (key: string) => { const s = familyStem(key); return s ? s.replace(/\d+$/, '') || s : null; };

export const allEntries = (): DictEntry[] => get().entries;
export const dictionaryStats = (): DictStats => get().stats;

/** Search names, codes and definitions: "10 yr ren conv", "cancer children", "LWLR". Best matches first. */
export function searchDictionary(q: string, limit = 25): DictEntry[] {
  const words = q.toLowerCase().split(/[^a-z0-9@&]+/).filter(w => w.length > 1);
  if (!words.length) return [];
  const k = codeKey(q);
  const scored: [number, DictEntry][] = [];
  for (const e of get().entries) {
    const hay = `${e.code} ${e.aliases.join(' ')} ${e.name ?? ''} ${e.series ?? ''} ${e.definition ?? ''} ${e.category}`.toLowerCase();
    let s = 0;
    if (e.key === k) s += 100; else if (k.length >= 3 && e.key.startsWith(k)) s += 20;
    for (const w of words) if (hay.includes(w)) s += 3;
    if (s >= Math.max(3, words.length * 3) || s >= 20) scored.push([s - (e.verification === 'needs_review' ? 1 : 0), e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1]);
}

const PAGE = (e: DictEntry) => [...new Set(e.sources.map(s => s.page).filter((p): p is number => p != null))].slice(0, 4);
/** One-line meaning for a code, from the dictionary only. null when the code is not in it. */
export function explainCode(code: string): { code: string; meaning: string; status: Verification | 'ocr' | 'family' | 'unknown'; cite: string } | null {
  const l = lookupCode(code);
  if (l.entry) {
    const e = l.entry;
    const pages = PAGE(e);
    const cite = e.sources[0]?.parse === 'glossary' || e.kind === 'term' ? e.sources.map(s => s.doc).join('; ') : `${PLAN_SOURCE}${pages.length ? `, p. ${pages.join(', ')}` : ''}`;
    const bits = [e.definition ?? 'Listed, but the description could not be read', e.currentlySold === true ? 'Currently sold.' : e.currentlySold === false ? 'No longer sold.' : '',
      e.verification === 'verified' ? '(Confirmed by Dispatch.)' : e.verification === 'documented' ? ''
        : e.kind === 'term' ? (e.verification === 'needs_review' ? '(Meaning not confirmed by an AIL source.)' : '')
        : e.sources.some(x => x.parse === 'clean') ? '(Type from the series heading on the list, not this code\'s own row.)'
        : '(Read from a hard-to-read part of the list: check the page.)'];
    if (l.match === 'ocr') return { code, meaning: `Probably ${e.code} (read with a letter O or l as a digit): ${bits.filter(Boolean).join(' ')}`, status: 'ocr', cite };
    return { code, meaning: bits.filter(Boolean).join(' '), status: e.verification, cite };
  }
  if (l.family) return { code, meaning: l.family.note, status: 'family', cite: PLAN_SOURCE };
  return null;
}

/** Codes found in free text (a question, a comment line) that the dictionary knows exactly. */
export function codesIn(text: string): DictEntry[] {
  const out: DictEntry[] = [];
  const seen = new Set<string>();
  for (const m of String(text ?? '').matchAll(/\b[A-Za-z0-9][A-Za-z0-9@&]{1,13}\b/g)) {
    const raw = m[0];
    if (!/[A-Z]/.test(raw) || raw.length < 2) continue; // codes are typed in capitals in questions and on policies
    const l = lookupCode(raw);
    if (l.entry && l.match === 'exact' && !seen.has(l.entry.key)) {
      // plain words in capitals ("WHOLE", "TERM") are not codes unless they look like one
      if (/^[A-Z]{2,}$/.test(raw) && raw.length > 4 && l.entry.kind === 'plan' && !/\d/.test(raw) && /^(WHOLE|TERM|LIFE|CANCER|RIDER|POLICY)$/.test(raw)) continue;
      seen.add(l.entry.key); out.push(l.entry);
    }
  }
  return out;
}

/** Lines for an AI prompt: the dictionary's meaning for each code, so Claude explains from it instead of guessing. */
export function dictionaryLines(codes: string[]): string[] {
  const out: string[] = [];
  for (const c of codes) {
    const x = explainCode(c);
    if (x) out.push(`${c}: ${x.meaning} [source: ${x.cite}${x.status === 'family' || x.status === 'ocr' ? '; NOT an exact match' : ''}]`);
  }
  return out;
}

export type { GlossaryTerm };
