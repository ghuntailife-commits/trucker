# Dispatch · Start here

Updated December 22, 2026, Eastern time. George Hunt owns Dispatch at dispatchdialer.com. This is a working record of decisions and evidence, not a transcript or deployment authorization. GitHub repository [ghuntailife-commits/trucker](https://github.com/ghuntailife-commits/trucker). The guides live on **docs/dispatch-shared-context** in [PR #2](https://github.com/ghuntailife-commits/trucker/pull/2). Read them there until integrated. Use **main** for shipped code and Vercel plus the live version for production state.

**Visual reviews** · George requests screenshots with fictional data at 100% and 67% by default. Preview links have been unreliable. Include the images directly in chat.

## Restart in a new thread

> Resume Dispatch as Codex, my UI and usability lead. Use GitHub ghuntailife-commits/trucker. Fetch DISPATCH_HANDOFF.md on docs/dispatch-shared-context and follow its reading list. Check current main, PR heads, reviews and deployment evidence. Reconcile newer decisions before acting. Tell me what shipped, what is blocked and what to do next. Start with the unresolved POS review if still open. Preserve Claude's work. No deployment or production changes without my explicit approval.

1. Read [current work](CURRENT_WORK.md) from the bottom up, [engineering map](PROJECT_CONTEXT.md), [rules](BUSINESS_RULES.md), [design](DESIGN_SYSTEM.md), [agent guide](AGENTS.md) and recent [log](DEVELOPMENT_LOG.md). Claude has a matching [guide](CLAUDE.md). Earlier instructions to ship, close or hold a PR may have been superseded. Check the actual PR, including base, comments and final diff.
2. For a local checkout verify remote, branch and uncommitted edits first. Fetch origin and read the guide via `git show origin/docs/dispatch-shared-context:DISPATCH_HANDOFF.md`. Do not switch branches over someone else's work. With the GitHub connector, use fetch_file with that explicit ref. If inaccessible, report which check failed.
3. George makes product and release decisions. Codex leads UI, UX, interaction and accessibility. Claude Code leads data, dialing rules, integrations and engine. Each reviews the other's changes. Record owner and intended files in CURRENT_WORK before edits. Keep one feature per review branch. Never push straight to main. Coordinate shared files, especially Results and POS. Do not overwrite local work or rewrite shared history.
4. Use synthetic fixtures and mocked providers. Never commit customer details, raw calls, credentials or environment values. Run npm test, npm run typecheck and npm run build for app changes. Identify any skipped checks or existing errors separately. Post exact preview links and revisions. A demo, a preview build, a merged PR and a live deployment are different evidence.
5. End every session by updating this snapshot when state changes, appending evidence to DEVELOPMENT_LOG and leaving the next owner a short CURRENT_WORK entry. Record approvals in BUSINESS_RULES and mark open choices **Proposed**. Share the exact PR and SHA, checks, limitations and next action with George. No automatic exchange of chat history between assistants.

## Release board

Snapshot checked against GitHub. Refresh before editing. [All reviews](https://github.com/ghuntailife-commits/trucker/pulls).

| Area | Last evidence | Next action |
| --- | --- | --- |
| [#33 Results](https://github.com/ghuntailife-commits/trucker/pull/33) | Merged into main as **1190d83**. George reports shipped. | Do not merge again. Check live version if needed. |
| [#32 POS](https://github.com/ghuntailife-commits/trucker/pull/32) | Released 88bc15c per Claude. No migration. | Rollback ac38157. |
| [#36 Spotter](https://github.com/ghuntailife-commits/trucker/pull/36) | Merged 906282b. READING ICM linked, 6 of 12 sources verified at last check. | Recheck remaining IDs after sync. Claude to review failed-read handling. |
| [#34 Impact helper](https://github.com/ghuntailife-commits/trucker/pull/34) | 9cb1697, conditional pass. Two-entry test fills the preview; Resume added. | George's two-entry test, Codex review. |
| [#38 Import safeguards](https://github.com/ghuntailife-commits/trucker/pull/38) | fdda01c, conditional pass. Opt-out fixed on every call path and across agents. | Codex review, then George. Ships before #35. |
| [#35 POS List](https://github.com/ghuntailife-commits/trucker/pull/35) | d63ef4c. Index must be regenerated for #41 c6eba00 (hold 20); declined-vs-lapsed footer fix on candidate 914e5a9. | Codex: take both into #35. Group C waits on #38 opt-out fix. |
| [#41 AIL dictionary](https://github.com/ghuntailife-commits/trucker/pull/41) | Claude c6eba00: RWLSMN held, WLSPL OCR split fixed, optional agentDescription. 920 tests, build. In POS candidate claude/pos-release-candidate 914e5a9 (970 tests). | Codex: #42 should take c6eba00 not its copy of 0e3b4f7. SOURCE_EXACT_APPROVED stays false. |
| [#29 Calendar](https://github.com/ghuntailife-commits/trucker/pull/29) | Released cf02171 per Claude. Earlier hold cleared. | Regression checks below. |
| [#23 Show Patterns](https://github.com/ghuntailife-commits/trucker/pull/23) | Shipped f3740d8. | Keep #26 disabled. |
| [#26 AI](https://github.com/ghuntailife-commits/trucker/pull/26) | Draft 7b42401 on main f3740d8, with Codex's a80316f. 1,193 tests, build pass. HOLD, production disabled. | Codex re-review, then George decides on one labeled validation run. No live AI before that. |
| [#4 registry](https://github.com/ghuntailife-commits/trucker/pull/4) | Parked draft fd1d8fe. | Separate owner-approved migration and release only. |
| #17, #24, #27, #30, #31 | Fictional sample viewers | Never merge or promote demos. |

## POS regression checks

Servicing starts with the main policy. An agent needs to understand an individual's existing coverage, update records and explore additional coverage. Other household members may have separate service opportunities. Keep the selected person, policy, owner, payer and dial target unambiguous. Retain original policy evidence and the main policy's priority. Keep phone-only language out of the product.

**Desktop blocker reported by Claude.** The main column collapsed to about 245 px at both 100% and 67% zoom. Premiums split inside the unit. Claude tested a one-line CSS correction reaching 842 px and 1266 px on his setup. Those are observations, not target CSS widths. Codex applied Claude’s CURRENT_WORK.md .root fix at b1e2b4e. Vercel preview passed. Simplified simulated layout matched Claude’s measurements, see DEVELOPMENT_LOG. Recheck inside the actual app shell, inspect the available width on .posdetail, .root and .posmain, then verify column sizing and unbroken dollar amounts. Earlier isolated checks missed this issue. Verify both themes, sidebar expanded and folded, mobile, real browser zoom and keyboard navigation. Record browser widths and measured results.

George requested removing the separate Service review and the fixed Questions to ask from POS. Keep factual flags with their policy even when collapsed. An empty beneficiary field describes the imported data only. Preserve the separate policy-specific AI cautions, notes, referrals and household editing. Keep money and units together and give each coverage amount its own space.

**Acceptance checks.** [Daylight sample](https://dispatch-git-review-pos-workspace-demo-ghunt.vercel.app/) · [Night sample](https://dispatch-git-review-pos-workspace-demo-ghunt.vercel.app/night.html) on #31. Verify preview revision before relying on it.

- Fictional Daniel has $75,000 whole life and $100,000 term from 2021 and 2025. Show $175,000 active life, $117.75/month and $25,000 accidental separately. Morgan has $150,000 and $39.25/month. Household life totals $325,000 and $157/month. Never double-count associated policies. Casey's previous decline is distinct from a lapse. Keep declined amounts out of active totals.
- Confirm person filters, jumps to the source policy, billing mode, paid-to date, due day and loan value when available. Preserve notes, dispositions, number selection, hidden drawer keyboard guards, Dial All cancellation on household change and appointment time reset. No real messages, calls or record edits for QA.
- Claude reported totals, primary ordering, decline history, terminology, dialing, notes, dispositions, night and phone layouts passed. Prior Codex evidence was 31 focused tests and simulated UI. Repeat after the width fix. Inspect app/ui/pos.tsx, posWorkspace.tsx, posWorkspace.module.css, src/pos/policy.ts and brief.ts plus the POS tests. No migration expected.
- #33 shipped Results independently. The POS page's all-source ALP today display is part of #32. Verify both together after integration. Keep other POS activity counts scoped to POS.

## Operating and design decisions

- Preserve George's Executive + Blend direction, bespoke detail, serif hierarchy, aligned amounts, restrained gradients and readable night surfaces. Light tables stay light. Preserve the existing density and avoid a large navy slab in daylight. Use quick hover, press, selection and focus feedback, reduced motion and no delay to dialing. Verify touch, keyboard, long names, loading, empty, error and failed-save states. Keep POS under Today and Night mode at the sidebar bottom. Use “contacts” on screen.
- Home prioritizes monthly production, this week's ALP, tomorrow's appointments, prior period at equal elapsed time and goal progress. Retain range switching. Agency months can start early. January 2027 starts December 21, 2026. Use src/rules/prodMonth.ts for production, actual local dates for appointments.
- Every eligible sale earns equal credit across sources. $240 Truckers + $380 Hardcards + $500 POS = $1,120. Preserve weekly Standard scope, monthly Trial treatment, exclusions and production dates. Results starts on All. Deliberate filters must not silently restrict full-period details. Check app/ui/results.tsx, src/team/board.ts and test/allSourcesAlp.test.ts.
- Contacts #6 combined #3 and #5, followed by #7 polish. Preserve work views, overview, drawer, saved filters, columns, density, review flags, Hung up in All active and Working, and lost deals addable to Today. Use the rules guide for Hardcards first, Undo, 75-day aging, 8-dial number rest, 14-dial returns, unchanged sweep and write-before-removal. Only George accesses Library. Leave src/rules, src/library and sweep changes to Claude.
- #14 combined Today, calendar, Results comparisons, focus, navigation, lookup and inventory improvements. Preserve active number context and correct row identity during auto-advance. Review #16 and #22 together for later interface and scheduling work. Calendar #29 restored past Called into history. Check drag, alternative controls, conflicts, nearby openings, resize, Undo, confirmation and reminder timing. Claude did not trigger a real Google round trip or reminder. Month status accessibility and differing hidden-weekend counts remain review items.
- #4 is independent of Library DNC check. Before considering release, reconcile mistaken-entry clearance with independent SMS opt-outs, partial batch failures, unavailable registry behavior for texts and native links, and sole-owner access. Read BUSINESS_RULES for opt-out keywords and voice timeout. Require explicit approval outside calling hours, migration first, verify backfill and permissions before code. Stop on mismatch.

## Show Patterns

Goal is to learn which observable booking behaviors correlate with attendance. Inspect call length, scheduling agreement, conflict resolution, benefit explanations, rapport, notes and pre-appointment confirmation/reminder texts. Keep appointment duration separate from call duration. No causal claims or automatic scoring of people. Truckers only. Keep POS, Hardcards, unverifiable lists and ambiguous shared-number evidence out. Never broaden eligibility because ALP spans all lists.

| Benchmark | First pass | Claude rerun reported December 22 |
| --- | --- | --- |
| Frozen 50 | 46 analyzed, four unexplained skips, 10 shows (21.7%) | 49 analyzed, one timeout. 48 of 50 verified Truckers. Reconcile eligibility before comparing rates. |
| Meeting duration / attendance ask | 44/44 and 2/2 | 47/47 and 3/3 |
| Time read-back | Four of five found, 13 false positives | Zero detected, six labeled positives missed. No evidence of usable recall. |

**Proposed fixes for review.** Clarify who speaks. The first benchmark described an agent repeating the accepted day and time. #26 separates client read-back and agent recap. Align labels and denominators before comparing. Add positive and negative examples covering proposed times, different days and exact agreements. Check speaker mapping, delayed transcripts and shared numbers on the server. Preserve automatic tool selection with one observation response, isolate invalid findings and mark unknowns. Retry timeout once then record a reason and continue. Missing starts affected 22 of 38 no-shows in Claude's review. Recover reliable timestamps or suppress affected timing and text comparisons. Investigate zero detections for hold, link and reason. Treat small groups cautiously. Proposed minimum ten per side and early-signal wording until 30 shows. Duration has little variation.

#26 at dcd75a7 builds those fixes: separate behaviors, code-checked evidence, speaker and shared-number checks, one retry, saved results and a server agent list. It stays off unless `SHOW_PATTERNS_AI=enabled`, `ANTHROPIC_API_KEY` and `SHOW_PATTERNS_AGENTS` are all set (an empty list means nobody). Accuracy on real calls is still unmeasured for the new definitions. George-only first. Only Austin and Gracie for any future pilot after George's test, subject to explicit authorization. Proposed 20–30 labeled calls each. Keep any rerun local to the authorized environment. Never paste raw records or API keys into a handoff. See CURRENT_WORK for the detailed review and DEVELOPMENT_LOG for earlier tests.

## 2026-12-22 · Product direction
George approved Show Patterns analytics in Results and personalized guidance in Coaching. George approved agency automation. Review the biweekly Impact helper separately from the POS list. See BUSINESS_RULES and DEVELOPMENT_LOG for proposed controls and test findings. No release approval.


## 2026-12-22 · Codex · Today draft #40 · f9d4c72
Today UI only on review/today-workspace from f3740d8, app/page.tsx and app/ui/todayDesk.module.css. No queue rule changes. George reviewing screenshots. Claude to verify integrated build, auto-dial, priority/quiet hours, sorting, resizing, backup numbers, notes, briefs and dispositions. No release authorized.

## 2026-12-22 · Codex cross-review
Main f3740d8. #35 5c0a44d (28 tests), #26 f65e3a0 (111 passed, 1 skipped), #40 6cd964d (3 tests). Automatic preview checks green. #26 stays disabled. #38 HOLD for DNC and ambiguous matching. #34 no-save two-entry pilot pending. #41 historical baseline test conflicts with #35, Select Life pending. See CURRENT_WORK.md for Claude reproductions and extraction timing, docs/ail-reference-ui.md for the proposed UI. No production action.

## 2026-12-22 · Codex · AIL reference #42 af647ef and Impact phone clarification
Draft review/ail-reference stacked on #41 99a62d3. Lazy POS plan hover/focus, tap for source, local code/form search, Spotter rail and drawer, import preview. Source-only, no calculation, AI or save changes. 16 focused tests, strict component typecheck, isolated Chromium fictional POS desktop 100%/67% and 390px, day and night, synthetic import preview exited without saving. Full Spotter and joint #35/#38 integration still due. No release authorization.

## 2026-12-22 · Codex · Today round two #40 96cea89
Draft against f3740d8. Appointment countdown using Dispatch clock, callback times, grouped queue tools, selected contact, History jump, paired Call and Text, clearer numbered results. Auto-dial order, line memo, shortcuts and backend unchanged. Fictional 100% and 67% screenshots for George. No release approval.

## 2026-12-22 · Claude · #38 at 7b14749
The DNC, wrong-number, ambiguous-match and preview fixes are in. Awaiting Codex re-review. No Impact batch before that, George's #34 two-entry test and his release OK. Details in CURRENT_WORK.md.

## 2026-12-22 · Codex · POS, evidence and Today cross-review

Base checked f3740d8. Draft updates only. No merge, production change, saved Impact record, external call, AI enablement or paid validation. Focused local checks with fictional records and mocked providers. GitHub reported successful preview checks for the four revised heads.

- #38 d23b34f (from 7b14749) HOLD. Visible radio choices with addresses and policy IDs, amber wrong-number indicators, red opt-out labels, highlighted changed destinations. 39 tests and original probes passed (other-contact opt-out, ambiguous order and changed target, name + ZIP alone, refresh with Impact DO NOT CALL). In isolated Chromium, selection enabled Save and leaving the only item out disabled it. Cancelled. Checked 1500/2250, phone 390, both themes.
- #35 d63ef4c HOLD. #41 0e3b4f7 index regenerated and checked, 290 term proposals, 14 senior, 22 held, 0 activated. FP and RSET-S removed. STRC10FN remains term. 28 tests passed. #38 ships first or together. Claude to keep #35 list wrapper plus dnc={dnc} at BOTH PosImport sites. #42 touches adjacent imports and policy preview. Keep both imports, #42 plan reference cell and #38 phone and choice cells. Local composition only, 88 focused POS/dictionary checks including original probe plus 12 #34 tests passed. Picker passed in combined fixture.
- #26 a80316f disabled. 240 passed, three expected failures, private validation skipped. Original mock duplicate event, extra POS number, old call = 1/0/0 sends. Seven evidence checks corrected, 59-word sample at 89/90/91s all ok. Four skip reasons grouped by count and original call positions. Claude: fix the three it.fails in test/showEvidence.test.ts and convert to normal assertions. “Six is fine, just not Tuesday” and “Yeah, I'm stuck at work then” wrongly count as agreement, “I will be there, just not at six” as a promise. Coverage remains estimated, including gaps at start/end. Two billable sends remain possible on retry or lost saves. No live validation.
- #43 4879b86 exact line extraction reviewed against main including memo inputs/dependencies, 18,000 randomized cases. #39 9905cff, #40 96cea89 and #43 together only. Keep both sets of page imports. 23 focused tests (10/5/8). Rechecked isolated Today 360–2250, selection and sort persistence, navigation, dark mode. Narrow tables scroll internally. Optional sort hint for name/dials, reason copy and repeated next contact deferred during integration. Claude to verify integrated application before George decides.
- #34 56b8adf unchanged. 12 fictional tests passed on own parser too. George's native two-entry test pending, preview only.
#42 347caec consumes #41 0e3b4f7. See CURRENT_WORK.md for the new #38 same-household DNC blocker and dictionary follow-ups.
