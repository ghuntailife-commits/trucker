// AIL words that are not rows of the plan abbreviation list: codes Impact prints that the list does not cover, codes
// George confirmed, and the short words the list itself uses inside descriptions. Each term says where it comes from
// and how sure it is. Nothing here is a generic insurance glossary: a term whose meaning no AIL source or George has
// given stays with definition null and verification 'needs_review', so it shows as unknown instead of a guess.
//
// To add AIL material later (another ARC abbreviation document, a status-code list), add terms with that document as
// their source and verification 'documented'.
import type { DictSource, ProductType, Verification } from './dictionary';

export interface GlossaryTerm {
  term: string;
  name: string | null;
  definition: string | null;
  /** Short plain-English line for agents; omit when the meaning is not confirmed. */
  agentDescription?: string;
  category: string;
  subcategory?: string;
  productType?: ProductType;
  aliases?: string[];
  life?: boolean | null; accidental?: boolean | null; rider?: boolean | null; restriction?: boolean | null;
  limitations?: string;
  sources: Omit<DictSource, 'parse'>[];
  verification: Verification;
  notes?: string[];
}

const LIST = 'AIL plan abbreviation list (ATWORK.TXT)';
const DISPATCH = 'Dispatch POS rules (2026-12-21)';
const GEORGE = 'Dispatch business rule (confirmed by the agency owner)';

export const GLOSSARY: GlossaryTerm[] = [
  // ---- confirmed by George, not on the list as printed --------------------------------------------------------
  { term: 'STRC10FN', agentDescription: '10-year renewable and convertible term life insurance.',  name: '10-year renewable and convertible term', category: 'Term', subcategory: 'Renewable and convertible term', productType: 'term',
    definition: 'Term life insurance: 10-year renewable and convertible term. Counts as term and as life coverage; not whole life, not accidental.',
    life: true, accidental: false, rider: null, restriction: null,
    sources: [{ doc: GEORGE, page: null, text: 'Confirmed by the agency owner, 2026-12-22: STRC10FN is 10-year renewable and convertible term insurance.' }],
    verification: 'verified',
    notes: ['Not on the plan list exactly. The list has TRC10FN, "10 Yr Ren/Conv" Female non-smoker (plan code 5 230 45, form 61000), which agrees.',
      'Applies to STRC10FN only. Other STRC codes need their own confirmation.'] },

  // ---- rider and benefit codes Impact prints on plan rows (not on the plan list) ------------------------------
  { term: 'ADB', agentDescription: 'Accidental death benefit rider. Pays only for accidental death; not life coverage.',  name: 'Accidental death benefit', category: 'Accidental death & dismemberment', subcategory: 'Rider', productType: 'accident', aliases: ['AD'],
    definition: 'Accidental death benefit rider. Dispatch counts it as accidental coverage, separate from life coverage.',
    life: false, accidental: true, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: 'ADB / ADD / AD&D lines count as accidental (acc), kept out of life totals.' }],
    verification: 'extracted',
    notes: ['The plan list mentions "ADB PROTECTOR" in comments (p. 64) but has no ADB row. Exact contract terms: not in the source.'] },
  { term: 'AD&D', agentDescription: 'Accidental death & dismemberment benefit. Pays only for accidental death or dismemberment; not life coverage. On an A71000 accident hospital policy it is included in that policy\'s premium, so its line shows $0.00.', name: 'Accidental death & dismemberment', category: 'Accidental death & dismemberment', subcategory: 'Benefit', productType: 'accident', aliases: ['ADD'],
    definition: 'Accidental death and dismemberment benefit. Dispatch counts it as accidental coverage, separate from life coverage.',
    life: false, accidental: true, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: 'ADB / ADD / AD&D lines count as accidental (acc), kept out of life totals.' }, { doc: GEORGE, page: null, text: 'On an A71000 accident hospital policy, AD&D is a standard benefit included in the policy premium ($10,000 per unit), so its line shows $0.00 annual premium.' }],
    verification: 'documented',
    notes: [] },
  { term: 'WP', agentDescription: 'Waiver of premium rider. No death benefit of its own.',  name: 'Waiver of premium', category: 'Riders and supplemental benefits', subcategory: 'Waiver of premium', productType: 'rider', aliases: ['WOP'],
    definition: 'Waiver of premium rider. Dispatch treats it as a rider with no death benefit of its own.',
    life: false, accidental: false, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: 'WP carries no death benefit of its own.' }], verification: 'extracted',
    notes: ['Not on the plan list. When premiums are waived and for which disabilities: not in the source.'] },
  { term: 'GIO', agentDescription: 'Guaranteed insurability option rider. No death benefit of its own.',  name: 'Guaranteed insurability option', category: 'Riders and supplemental benefits', subcategory: 'Guaranteed insurability options', productType: 'rider',
    definition: 'Guaranteed insurability option rider. Dispatch treats it as a rider with no death benefit of its own.',
    life: false, accidental: false, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: 'GIO carries no death benefit of its own.' }], verification: 'extracted',
    notes: ['Not on the plan list. Option dates and amounts: not in the source.'] },
  { term: 'TERM ILL', agentDescription: 'Terminal illness rider. Not term insurance; no death benefit of its own.',  name: 'Terminal illness', category: 'Riders and supplemental benefits', subcategory: 'Accelerated benefit', productType: 'rider',
    definition: 'Terminal illness rider. Dispatch treats it as a rider with no death benefit of its own (it is not term insurance).',
    life: false, accidental: false, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: 'TERM ILL (terminal illness) carries no death benefit of its own.' }], verification: 'extracted',
    notes: ['Starts with the word TERM but is not term insurance.'] },
  ...['CHR', 'SPR', 'AIR', 'PWR', 'ABR', 'CR'].map((t): GlossaryTerm => ({
    term: t, name: null, definition: null, category: 'Riders and supplemental benefits', productType: 'rider', life: null, accidental: null, rider: true,
    sources: [{ doc: DISPATCH, page: null, text: `${t} is on Dispatch's rider list (no death benefit of its own).` }], verification: 'needs_review',
    notes: ['Dispatch already treats this as a rider, but no AIL source in the project says what it stands for. Ask your manager; the ARC rider list is needed to confirm it.'] })),

  // ---- words the plan list uses inside its descriptions ---------------------------------------------------------
  { term: 'Ren/Conv', agentDescription: 'Renewable and convertible (term plans).',  name: 'Renewable and convertible', category: 'Term', subcategory: 'Renewable and convertible term', aliases: ['Ren/Con', 'R&C', 'Ren Conv'],
    definition: 'Used in term plan names ("10 Yr Ren/Conv", "5 Yr Term Ren/Conv"): term that can be renewed and converted.',
    sources: [{ doc: LIST, page: 82, text: '5 230 00 TRC10MS 61000 10 Yr Ren/Conv Male SM NO L8' }], verification: 'extracted',
    notes: ['Conversion rules (to what, until what age) are not in the list.'] },
  { term: 'NS', agentDescription: 'Non-smoker rates.',  name: 'Non-smoker', category: 'Underwriting', subcategory: 'Tobacco class', aliases: ['Non-Sm', 'Non-Smoker'],
    definition: 'Non-smoker rate class. Plan codes ending in N (MN, FN, UN) are the non-smoker versions on the list.',
    sources: [{ doc: LIST, page: 82, text: '5 230 05 TRC10MN 61000 Male NS NO L8' }], verification: 'extracted' },
  { term: 'SM', agentDescription: 'Smoker rates.',  name: 'Smoker', category: 'Underwriting', subcategory: 'Tobacco class', aliases: ['Smoker'],
    definition: 'Smoker rate class. Plan codes ending in S (MS, FS, US) are the smoker versions on the list.',
    sources: [{ doc: LIST, page: 82, text: '5 230 00 TRC10MS 61000 10 Yr Ren/Conv Male SM NO L8' }], verification: 'extracted' },
  { term: 'MT Unisex', agentDescription: 'Unisex-rate version (Montana).',  name: 'Montana unisex rates', category: 'Underwriting', subcategory: 'Rate basis',
    definition: 'Unisex-rate version of a plan, marked "MT Unisex" on the list (Montana). Codes with U in the sex position (US, UN) are these.',
    sources: [{ doc: LIST, page: 60, text: '1 222 06 WLEXUN 21000 MT Unisex Male Non-Sm NO' }], verification: 'extracted' },
  { term: 'WA', agentDescription: 'Washington State version of the plan.',  name: 'Washington version', category: 'Other', subcategory: 'State version',
    definition: 'A plan code ending in WA is the Washington State version of the plan.',
    sources: [{ doc: LIST, page: 60, text: '1 222 02 WLEXMSWA 21000 WA Male Smoker NO' }], verification: 'extracted' },
  { term: 'CV', agentDescription: 'Cash value.',  name: 'Cash value', category: 'Cash values', aliases: ['Cash value'],
    definition: 'Cash value. The list notes the cash value interest basis on whole life plans, e.g. "4.5% CV".',
    sources: [{ doc: LIST, page: 60, text: '1 222 20 RWLEXMS 21000 whole Life Male Smoker YES rates - 4.5% CV - band' }], verification: 'extracted',
    notes: ['Actual cash values come from the rate book (Spotter cash value calculator), not from this list.'] },
  { term: 'ETI', name: 'Extended term (nonforfeiture)', category: 'Nonforfeiture options', subcategory: 'Extended term insurance',
    definition: 'Listed as its own plan code for older plans ("ETI801 707 ETI for 21PL41"). The list does not spell ETI out.',
    sources: [{ doc: LIST, page: 77, text: '1 801 51 ETI801 707 ETI for 21PL41' }], verification: 'needs_review',
    notes: ['Commonly "extended term insurance", but no AIL source here says so: confirm before teaching it.'] },
  { term: 'NFO', name: 'Nonforfeiture option', category: 'Nonforfeiture options',
    definition: 'Listed as its own plan code for older plans ("676NFO 858 NFO Opt for 21PLRP"). The list does not spell NFO out.',
    sources: [{ doc: LIST, page: 74, text: '1 676 51 676NFO 858 NFO Opt for 21PLRP' }], verification: 'needs_review',
    notes: ['Read as "nonforfeiture option" from context ("NFO Opt"); not spelled out in the source.'] },
  { term: 'Pay Life', agentDescription: 'Life insurance paid for a set number of years.',  name: 'Limited-pay life', category: 'Whole life', subcategory: 'Limited pay', aliases: ['PL'],
    definition: 'Used in older plan names ("21 Pay Life", "20 Pay Life"): life insurance paid for a set number of years.',
    sources: [{ doc: LIST, page: 77, text: '1 781 01 21PL58 807 21 Pay Life NO' }], verification: 'extracted' },

  // ---- words Impact prints on policies that no source here explains yet (kept visible as unknown) ----------------
  ...['RATED', 'PERM TABL', 'POL MD', 'DLR', 'AP1', 'AP1GO', 'UWLT3', 'PSRET', 'NOWOP', 'NOADB', 'NOGIO', 'PO-POS', 'P-POS', 'RF-REF'].map((t): GlossaryTerm => ({
    term: t, name: null, definition: null, category: /RATED|TABL/.test(t) ? 'Ratings and table ratings' : /^(AP1|AP1GO|UWLT3|PSRET)$/.test(t) ? 'Policy requirements' : /POS|REF/.test(t) ? 'Administrative and processing codes' : 'Policy comments and special notices',
    restriction: /RATED|TABL|^NO/.test(t) ? true : null,
    sources: [{ doc: 'Impact policy pages seen in Dispatch', page: null, text: `${t} appears on Impact policy pages.` }], verification: 'needs_review',
    notes: ['Seen on Impact policies; no AIL source in the project defines it yet. Needs the ARC abbreviation material for statuses, requirements and comments.'] })),
];
