# AIL policy dictionary · src/ail

Owner: Claude Code (data and lookups). Codex owns every screen that shows it. Built 2026-12-22 for George's Priority 1.

## What it is

One typed dictionary of AIL plan codes and policy words, usable from POS, Impact imports, AI policy briefs and Spotter.
Definitions only: it never changes a total by itself. `src/ail/coverage.ts` is the separate, reviewed layer for calculations.

| File | What |
| --- | --- |
| `src/ail/data/planRows.json` | 2,800 rows extracted from AIL's plan abbreviation list (ATWORK.TXT, George's 129-page PDF). Each row: plan code, abbreviation, form, description, currently sold, comments, page, how cleanly it was read. |
| `src/ail/glossary.ts` | Words that are not rows of that list: George's confirmed STRC10FN, the rider codes Impact prints (ADB, WP, GIO, TERM ILL...), words the list uses (Ren/Conv, NS, SM, MT Unisex, WA, CV, ETI, NFO, Pay Life), and Impact words no source defines yet (RATED, PERM TABL, POL MD, AP1GO, NOWOP...) kept as unknown. |
| `src/ail/dictionary.ts` | Builds the entries and the lookups. |
| `src/ail/coverage.ts` | Calculation layer: which codes may count as whole life, term or accidental. |
| `src/ail/spotter.ts` | Spotter: instant answers to "what does CODE mean", and dictionary lines for Claude. |
| `scripts/ail-dictionary/extract.mjs` | Re-runs the extraction from the PDF's text (`pdftotext -raw`, one page at a time). The PDF stays out of Git. |

## Interface for Codex

```ts
import { lookupCode, explainCode, searchDictionary, codesIn, allEntries, dictionaryStats } from 'src/ail/dictionary';
import { classifyCoverage, calculationKind } from 'src/ail/coverage';

lookupCode('LTLR-mn')   // { match: 'exact', entry: DictEntry }   case, spaces, punctuation, OCR O/0 ignored
lookupCode('WLEX4FN')   // { match: 'family', entry: null, family: { stem: 'WLEX', members, note } }  never the same product
lookupCode('QQZZ9')     // { match: null, entry: null }           show the raw code + "Not in AIL's list"
explainCode('STRC10FN') // { meaning, status: 'verified' | 'documented' | 'extracted' | 'needs_review' | 'family', cite }
searchDictionary('10 yr ren conv')   // DictEntry[] for a reference / search box
classifyCoverage('TRC10FN')          // { kind: 'term', basis: 'source_exact', reviewed: false, why }
```

`DictEntry` fields: `code` (as printed, never rewritten), `key`, `kind` ('plan' | 'term'), `name`, `definition`,
`category`, `subcategory`, `productType`, `aliases`, `planCodes`, `forms`, `series`, `seriesCodes` (plan-code series the rows sit in, e.g. "1 227"), `agentDescription` (short plain-English line for agents, or null), `variant` {sex, tobacco, state},
`currentlySold`, `coverage` {life, accidental, rider, restriction} (null = source silent), `limitations`, `sources`
[{doc, page, planCode, text, parse}], `verification`, `conflicts`, `notes`.

UI suggestions (Codex decides): hover/tap on a plan code in POS shows `explainCode(code).meaning` + `cite`;
`verification` drives the marker: verified and documented plain, extracted "check the page", needs_review and family
"not confirmed", no match "unknown code". Show `notes` on expand. The JSON is about 0.5 MB: import it in server code or
lazily (`await import('src/ail/dictionary')`) on the client, not in the first bundle.

Lookup order: exact, OCR/alias spelling, a family George confirmed (LWLR, RWLR), then a flagged stem family. A family
match never sets a product type or a coverage kind.

## Verification levels

- **verified**: confirmed by the agency owner: STRC10FN, and listed LWLR and RWLR codes the list also calls whole life (no conflicts).
- **documented**: the code's own row was read cleanly and names the product.
- **extracted**: on the list, but the type comes from the series heading (most rows only say "Fem NS" under a heading
  like "10 Yr Ren/Conv"), the comment column, or a stacked part of the scan.
- **needs_review**: little beyond the code could be read, or no AIL source defines the word.

## Calculation layer (coverage.ts)

`calculationKind(code)` returns a kind only for reviewed rules: George's confirmations and Dispatch's existing rider
rules (ADB accidental; WP, GIO, TERM ILL, PWR, ABR, AIR, CHR, SPR no death benefit). Codes AIL's list documents
(`basis: 'source_exact'`) remain proposals except for the 14 exact senior whole-life codes on page 53 approved by George on 2026-12-22 (see SENIOR_APPROVED). Count in-force face amounts as whole life and retain graded designations. Face amount alone does not establish the amount payable during a graded period. Keep SOURCE_EXACT_APPROVED false. Unknown codes return null:
left out of totals and flagged, never defaulted to whole life. POS totals still use `coverageKind` in
`src/pos/policy.ts` (PR #35); nothing here changes them.

Lookups say `exact` only for the code as typed; a match that needs a letter O read as zero is `ocr` and never counts. Select Life (plan series 1 227 / 1 627) is `held`: the list calls it "Select Life", not whole life, and the comment column is never used for a type.

`compareWithDispatch(coverageKind)` lists every listed code where a Dispatch classifier and the list disagree.

## Source limits

The PDF is a Google Doc of OCR text with its table columns flowed together. 1,989 of 2,800 rows read cleanly; the rest
keep their raw text and page for review. Google Docs also turned "$...$" spans into math symbols on pages 16, 17, 42, 54, 56, 59, 88 and 89 (spaces lost);
the extractor rebuilds what it can and flags the rest. The list covers plan codes only: it has no rider
list, billing modes, policy statuses, requirements, nonforfeiture options or beneficiary terms. Those categories exist
in the schema and glossary, empty or unknown, until an AIL source for them is added.

## agentDescription

Built only from the source's words: product type plus what the plan name states (term length, renewable/convertible,
level, term to age N, N-pay, single premium, senior) and sex/tobacco when every row agrees. Select Life reads "Select
Life plan (coverage type not confirmed)". Null for conflicting rows, needs-review entries and glossary words without an
AIL meaning. Never contains approval notes or source references; the verbatim wording stays in `name` and `sources`.
