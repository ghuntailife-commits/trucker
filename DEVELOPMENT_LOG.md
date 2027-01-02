# Dispatch development log

Keep this log chronological. For earlier implementation history, read [the project changelog](docs/CHANGELOG.md). Entries here distinguish repository evidence, work in review and future ideas.

## 2026-12-21 · Baseline reviewed by Codex

At [main 7524dbd](https://github.com/ghuntailife-commits/trucker/tree/7524dbde56974e92acd7d706b96961e1a49df8cb), Executive Home includes month, year and custom ALP ranges, weekly activity, a prior-month comparison, tomorrow’s schedule and goals. Production month overrides accommodate push months. Calendar code includes local-time day moves and overlap checks for appointments, callbacks, personal events and Google Calendar. These are code observations, not a production audit.

## 2026-12-21 · Contacts candidate · Codex

[PR #1](https://github.com/ghuntailife-commits/trucker/pull/1) at [7943739](https://github.com/ghuntailife-commits/trucker/commit/79437392e23b78ea226b939482aee8e6c116f29b) spans four commits and 35 files.

- Added work views, configurable columns and density, record details, saved filters, optional sidebar, clickable summaries and seven-day activity. Review flags surface shared numbers, repeated calls, untouched contacts, missing details and local calling hours.
- Distinguished explicit declines, hang-ups, transfers, rest and DNC. Added Library handout protections and agency suppression checks for imports, outbound communication and provider opt-outs.
- Corrected expanded-record layout and state/status counts when a review filter is active.
- Preview build and targeted tests passed. The production migration was declined. No app merge or registry backfill occurred in this session. See [release dependencies](CURRENT_WORK.md).

## 2026-12-21 · Shared documentation · Codex

Created parallel entry points and shared guides on `docs/dispatch-shared-context` for independent review. This branch contains documentation only. Claude’s local edits remain unknown until reviewed. Dialer efficiency, calendar refinements, analytics and inventory reporting remain possible future work.

## 2026-12-21 · Revised Contacts rules · Codex

[ae73e23](https://github.com/ghuntailife-commits/trucker/commit/ae73e23b7ee6911da331429e040667b90e7f7d83) supersedes the earlier Contacts routing. See [approved rules and proposed details](BUSINESS_RULES.md). Kept the workspace and durable returns. Corrected hang-up retries, Hardcards, 75-day declines, backup rotation, sweep cadence, wording and voice outage handling. Added owner corrections and narrowed inbound opt-outs.

32 targeted tests passed. Mocked registry permissions, synthetic UI and isolated migration checks passed. No production changes. George must approve release outside calling hours. Future ideas in prior entries remain **proposed**.

## 2026-12-21 · Codex · Split Contacts for cross-review

The earlier combined branch is superseded and #1 was closed without merging. Recorded scope first in 7a9c175. Both replacement PRs branch from main 7524dbd. No migration, deployment to production, live outreach or edits to Claude’s branches.

- [A · #3](https://github.com/ghuntailife-commits/trucker/pull/3) · b67a5a2 · Interface only. Preserved the existing engine and fixed review-flag restoration in saved filters. 19 targeted tests plus a synthetic component exercise passed.
- [B · #4](https://github.com/ghuntailife-commits/trucker/pull/4) · fd1d8fe · Draft registry and checks. Five targeted tests, isolated database checks including a second admin, and mocked API correction tests passed. No hosted staging or real provider tests. Confirm integration with Claude’s DNC check queue before release.
- A local three-way merge of the shared Contacts component succeeded. Recheck after any changes. Claude reviews A and B. Codex reviews the rules branch when published. See CURRENT_WORK.md for previews.

## 2026-12-21 · Live work and dialing rules · Claude

- Live on main today (George tapped each): Team tree on Results > Team (e370dd1), Library "With numbers" tab with Fresh/Aged pills and All/Fresh/Aged switch (7524dbd), editable agent emails (f464907), consultant branches (fa7a9db, 0723a45).
- [PR #5](https://github.com/ghuntailife-commits/trucker/pull/5) · claude/dialing-rules: Not interested leaves for Aged (75 days), Hung up stays, DNC goes to the Library with a DNC check that George clears. 790 tests and the build pass. Not live; waiting on Codex's review.
- Branch-only, keep off main: 86d3bd1 auto-hangup, a0b4d02 Zoom, 20a2384 + 2719ba8 hide George from Victor, 6ae1682 Twilio ringback. Claude's working branch is wip/auto-results.
- Typecheck note: main has an old tsc error in test/nonEnglish.test.ts; ignore it.

## 2026-12-21 · Codex · PR #3 b67a5a2 visual review

Daylight and Night checked with 48 synthetic contacts in an isolated component at 779 × 535. Google returned to production. Authenticated preview, full shell, record detail and integrations remain unverified. The isolated record failed to open with stubbed dependencies. No application, data, schema or deployment changes.

Proposed UI work for Codex after review

- Collapse the empty inspector and group secondary views on narrow screens. Header started at y=1110. Keep next step and actions visible within 706px of available table width (1197px content).
- Improve active filter contrast, label chart days, separate no-shows from Booked and offer a reset for filtered empty results. Verify Hung up visibility with Claude's branch before release.

## 2026-12-21 6:20 PM · Contacts release · Claude

LIVE main 06952d1 (George tapped "Put it live now"; Vercel: Deployment has completed). [PR #6](https://github.com/ghuntailife-commits/trucker/pull/6) = PR #5 rules + Codex's PR #3 Contacts screens + Claude's fixes (Hung up in All active and Working with a retry step, lost deals addable to Today per George, Move-to-library wording). PR #3 and PR #5 content are on main; close them. Codex's refinement pass should branch from the latest main. PR #4 stays parked.

## 2026-12-21 6:33 PM · Contacts polish release · Claude

LIVE main 9fe78cf ([PR #7](https://github.com/ghuntailife-commits/trucker/pull/7), Codex's refinement pass). George tapped "Put it live now" after Claude's review (see CURRENT_WORK.md); Vercel reports the deployment completed. Next: PR #4 (suppression) stays parked until its review gaps are fixed and George OKs a 9 PM migration.

## 2026-12-21 7:40 PM · PR #7 post-deploy check · Claude

George approved PR #7 again at 7:35 PM. It was already merged and live: main = 9fe78cf (PR #7 head, merged 6:29 PM), and Vercel reports success ("Deployment has completed"). Smoke test on www.dispatchdialer.com via George's Chrome: the page loads with no console errors, and the production bundles contain PR #7 strings (Clear all, More views, empty-state text, column resize hint) and PR #6 strings (DNC check, new Not interested tag, Hung up retry). Not done: clicking through Contacts signed in, because George had Dispatch open in another tab and taking over that tab would interrupt him.

## Entry template

Copy this section for each handoff. Do not paste private customer details.

- Date, contributor, branch and PR or commit
- User-facing change and decision behind it
- Affected modules, schema and compatibility
- Tests run, actual results and unverified paths
- Migration and deployment state, recovery notes and next owner

## 2026-12-21 · Codex · [Contacts PR #7](https://github.com/ghuntailife-commits/trucker/pull/7)

- review/contacts-polish from 06952d1. GitHub already listed #3 and #5 as closed and merged via #6. Only app/ui/contacts.tsx, app/ui/contactInsights.tsx and app/globals.css changed. No rules, sweep, library, migration or production changes.
- Reclaimed empty panel width. Added list picker, persistent filters between work views, removable chips, empty recovery, clearer selection contrast, overview day counts, weekday labels, resize feedback and focus return.
- Synthetic Daylight and Night checks at 779 × 535 moved the table header from y=1110 to 561 in the isolated screen. Confirmed row focus after closing details. Five Vitest checks passed for contact signals and dialing list. Temporary mocked component checks passed for saved views, search reset, appointment confirmation, density, Hung up visibility and lost deals + Today.
- [Vercel preview](https://dispatch-git-review-contacts-polish-ghunt.vercel.app). Claude to review desktop and phone layouts, board, filter scope and column sizing in the authenticated app. George owns release.

## 2026-12-21 · Codex · Interface review from 9fe78cf

Each link opens an independent Vercel preview. Claude reviews before George deploys. No database migration, production writes, changes to src/rules, src/library or useDialer, or production deployment.

- [#8](https://github.com/ghuntailife-commits/trucker/pull/8) · [calendar preview](https://dispatch-git-review-calendar-experience-ghunt.vercel.app) · 1841799 · Booking previews, conflict intervals, contact time and nearby slots. Contact bookings remain 30 minutes.
- [#9](https://github.com/ghuntailife-commits/trucker/pull/9) · [today preview](https://dispatch-git-review-today-experience-ghunt.vercel.app) · aea067c · Progress in the selected queue, active number, collapsible call brief and Enter key handling.
- [#10](https://github.com/ghuntailife-commits/trucker/pull/10) · [analytics preview](https://dispatch-git-review-analytics-experience-ghunt.vercel.app) · fd5d9af · Monthly ALP by assigned day, prior-period cutoff, split, projections and drill-down.
- [#11](https://github.com/ghuntailife-commits/trucker/pull/11) · [polish preview](https://dispatch-git-review-polish-experience-ghunt.vercel.app) · 534e6f9 · Draft · focus, dialogs, active navigation, feedback and reduced motion.
- [#12](https://github.com/ghuntailife-commits/trucker/pull/12) · [commands preview](https://dispatch-git-review-commands-experience-ghunt.vercel.app) · 30a8888 · Draft · page and contact search. No dial, booking or data write shortcut.
- [#13](https://github.com/ghuntailife-commits/trucker/pull/13) · [inventory preview](https://dispatch-git-review-inventory-experience-ghunt.vercel.app) · 1b401de · Draft · admin inventory review, shared phone flags and hidden selections. Reconcile with #4 before merge.

Six Vitest grid and production-period checks passed. Temporary synthetic checks covered calendar conflicts and alternatives, queue progress, ALP cutoffs, reassigned sales, DST, shared numbers and DNC exclusions. Command keyboard test used simulated dialog methods in jsdom. Local three-way merge of #9 and #12 now applies cleanly and the merged page transpiles. Review combined app behavior, phone layouts, native keyboard focus, provider states, theme contrast and admin boundaries with synthetic accounts before release. No authenticated end-to-end review or full suite in this session.

## 2026-12-21 · Codex · Integrated interface preview

[Interactive sample](https://dispatch-git-review-dispatch-sample-ghunt.vercel.app) · [Combined app](https://dispatch-git-review-dispatch-combined-ghunt.vercel.app)

Use the sample for edits. Look for “Sample data · Local only”. The combined app can use real services and Google sign-in can redirect to production. #17 is a demo only. Never merge it. #16 remains a draft for George. No release or review request.

Integrated #14 with main through #15 in #16. Extended command shortcuts, calendar feedback and reminders, monthly ALP and team detail, and assignment history. Both Vercel builds passed. Targeted production-day and chart tests passed. Checked the sample callback form, January rollover on Dec 21 and daily ledger expansion. Pending full regression suite, phone and theme checks, provider verification and duration support for contact bookings. No engine or production changes.

## 2026-12-21 8:35 PM ET - PR #14 UI integration LIVE (Claude)
- George approved. main e163032 -> 6412dbc (Codex PRs #8 calendar, #9 Today, #10 analytics, #11 polish, #12 Ctrl+K command center, #13 inventory, plus Claude fix 0b3ed96 Enter-on-selected-Today-row, merged with POS PR #15).
- Checks before push: 800 tests, tsc clean, next build passed. Vercel status: success, "Deployment has completed".
- Smoke test: production bundles contain PR #14 strings (Projection starts after the first full day, Go to page, Rest ends within 7 days, No prior dials) plus DNC check / Hung up from PR #6.
- PR #4 (DNC registry / suppression) still separate and not deployed.
- wip/auto-results merged with main (7e483eb).

## 2026-12-21 8:45 PM ET - Hotfix: stacked names in Today On the line (Claude)
- Bug from PR #9 (in #14): QueueHint and the name h2 were siblings with the same React key (current.id), so old names piled up when picking rows. QueueHint now key qh-<id>, PosOnLine pos-<id>.
- LIVE main 858a28d (George tapped; includes POS #18 023d8a9). 806 tests, build passed, Vercel success. Lesson for reviews: never reuse the same key on sibling elements.

## 2026-12-21 · Codex · Results and responsive review
[Explore desktop and phone sizes](https://dispatch-git-review-dispatch-sample-ghunt.vercel.app/sizes.html) · [Sample app](https://dispatch-git-review-dispatch-sample-ghunt.vercel.app) · [Combined application](https://dispatch-git-review-dispatch-combined-ghunt.vercel.app)

#16 connects activity, funnel, comparisons, daily history, reach, sale and outcome marks to their records. No answer is an aggregate estimate. Combined historical Hung up / Not interested is labeled explicitly to match the existing reporting category. Uses the existing production dates and role context. Added shared loading and motion feedback, phone header and filters, consistent calendar columns and narrow chart and leaderboard layouts. No calendar engine, assignment or dialing changes.

#17 is isolated and must never merge. Vercel runs Vitest with test-only environment and shows totals on the size selector. Checked Home, Today, Appointments, Contacts, Contact library and Results for document overflow in Chromium at desktop, 390 and 320 CSS pixels in both themes. Checked tablet Results and verified sample 30-day connects (395) and daily connects (6) matched the corresponding records. Browser width simulation only. No physical iPhone or Android testing, carrier calls, production data writes or live Google sync. Claude owns booking duration, provider and reminder integration. George retains release approval.

Final #16 790ba11 and #17 6540a49 both built successfully. 804 passed, 0 failed and 0 skipped on #17. Rechecked the header after widening View as in both mobile sizes and themes. No merge or production deployment.

## 2026-12-21 9:30 PM ET - PR #16 review + calendar engine (Claude)
- Branch claude/calendar-engine, PR #22, head f7ce913. Merged main 8923fd7 into Codex #16 790ba11 (globals.css: kept main's newer POS styles + Codex's block).
- c4cd6c0 Results drill-down fixes. f7ce913 calendar engine (stored lengths, resize, Google length sync, safe moves, Length picker).
- 839 tests pass (28 new), tsc clean, build passes. Demo checked: grid stretch, Length picker, toast Undo, phone layout. No migrations. Not deployed.
- 660f1c3: callbacks with no length hold 10 min in Dispatch (George's choice). 839 tests, tsc, build pass.

## 2026-12-21 · Codex review · Hold #22 at 660f1c3
Vercel green. Independently ran the 28 calendar engine tests successfully. Four additional synthetic regression probes failed. No live calls, database writes or Google changes. Keep PR #21 separate. Merge current main (including POS fix #20, 0d999cc) into the candidate and test the combined tree again. Do not merge #16 separately.

- High · [Google changes](https://github.com/ghuntailife-commits/trucker/blob/660f1c346a29661a11a3895bf49c7afaefcd9a03/src/live/useGoogleCalendar.ts#L83-L94) bypass moveBooking. Moving from A to B leaves remOffAt pointing to A, so the reminder planner can send for B. confirmedAt survives and can suppress the wrong message. Carry the opt-out and clear confirmation on a move. Keep both for a pure resize.
- High · Same hook applies responses to the latest contact by ID without checking the submitted booking. A later local edit or closed booking can be overwritten. Compare original kind, time and duration before applying, retry using current state, and cover out-of-order responses.
- High · [Reschedule form](https://github.com/ghuntailife-commits/trucker/blob/660f1c346a29661a11a3895bf49c7afaefcd9a03/src/app-store/useDialer.ts#L390-L397) builds a successful change on moved.refused. Propagate refusal without writing or reporting success. Test a stale/past time.
- [Google planner](https://github.com/ghuntailife-commits/trucker/blob/660f1c346a29661a11a3895bf49c7afaefcd9a03/src/calendar/google.ts#L39) only imports appointment changes. A contact callback resized in Google from ten to twenty minutes produces no move. Distinguish real callbacks from personal events, which also use callback kind. Validate times and lengths.
- Retry · The hook sets status error on failed sync. Both automatic scheduling effects only run while connected. Test network failure then recovery without reload or duplicate sends. Check calendar_events persistence errors in app/api/calendar/sync/route.ts.
- UI · Test resizing into a conflicting appointment. app/ui/appointments.tsx resizeTo calls rebook directly. Ten-minute callbacks still have a half-hour minimum drawn height and drag step. Team blocks still assume 30 minutes. Confirm timing and collision indication.

<details><summary>Local synthetic reproductions for Claude · save as test/calendarReview.test.ts</summary>

```ts
import {expect,it,vi} from 'vitest'
import {contact,TZ} from './helpers'
import {TAGS} from '../src/rules/tags'
import {useGoogleCalendar,wantedEvents} from '../src/live/useGoogleCalendar'
import {planSync,hashOf} from '../src/calendar/google'
vi.mock('react',()=>({useEffect:()=>{},useRef:x=>({current:x}),useState:x=>[x,()=>{}],useCallback:x=>x}))
vi.mock('../src/live/supabase',()=>({LIVE:true,db:()=>({auth:{getSession:async()=>({data:{}})}})}))
vi.mock('../src/app-store/useMyEvents',()=>({useMyEvents:()=>({ready:true,events:[],look:{}})}))
const at=Date.now()+86400000, next=at+3600000
const c=contact({tag:TAGS.scheduled,callAt:at,confirmedAt:at-1000,remOffAt:at})
async function run(mutate=()=>{}){
 let result=null
 const item={...c}
 vi.stubGlobal('fetch',async()=>{mutate(item);return {json:async()=>({connected:true,moves:[{contactId:c.id,start:next}]})}})
 await useGoogleCalendar('test',[item],TZ,true,([v])=>result=v).sync()
 return result
}
it('moves opt-out to new appointment',async()=>expect((await run()).remOffAt).toBe(next))
it('clears old confirmation',async()=>expect((await run()).confirmedAt).toBeNull())
it('rejects response after local time changes',async()=>expect(await run(item=>item.callAt=next+3600000)).toBeNull())
it('accepts Google callback resize',()=>{
 const w=wantedEvents([{...c,tag:TAGS.callback}],Date.now())[0]
 const plan=planSync([w],[{uid:w.uid,google_id:'g',contact_id:c.id,start_at:at,hash:hashOf(w)}],new Map([['g',{start:at,end:at+1200000,cancelled:false}]]),Date.now())
 expect(plan.moves[0]?.mins).toBe(20)
})
```

The mock simulates the latest contact changing during a request. Add a rendered-hook test with a new contact array when implementing. Run Vitest, typecheck, build and verify in staging before approval.
</details>

## Codex · Show patterns
[Show patterns preview](https://dispatch-git-review-show-demo-ghunt.vercel.app/sizes.html) · Results → Show patterns in the individual view. #23 7877929 is a separate draft against #22. #24 bf9e895 is a disposable sample viewer only. Never merge #24. Preview uses 96 fictional appointments and a fixed date sample. No real customer data or production actions. Vercel builds passed. 846 tests passed in the sample build including seven new analytics tests. The four extra calendar probes are separate from that suite. Checked Results at desktop and small phone widths in daylight and night modes, plus the transcript filter. Check authorized staging data coverage and permissions before release. This is keyword-based association analysis, with timing and missing-record limits. No team pooling or causal inference.

## 2026-12-21 · Codex · AI-assisted Show patterns
[Try the fictional example](https://dispatch-git-review-show-insights-demo-ghunt.vercel.app/sizes.html) under Results → Show patterns → Inside the booking call. Select Client repeats the time and open a no-show to check the numbered dialogue. #26 ab97485 builds on #23. #27 991d732 is a static sample only, never merge it.

23 transcript behaviors with speaker checks, evidence, conversation measures and observed show-rate comparisons. Outcomes hidden from the model. No production access or real AI calls in this review. Both Vercel previews green, 48 focused local tests and scoped typecheck passed. Demo reports 859 passed. Verified transcript drill-down and small phone width. Separate #22 calendar retest at 211c6ce passed all four previously failing checks.

Before release reconcile #23 with the calendar fixes and review #26 separately. Keep SHOW_PATTERNS_AI off pending privacy and spend review. Validate the configured model, speaker labels and citation accuracy in approved staging. Masking is partial. Runs are session-only and can incur repeat costs. No production deployment.

## 2026-12-21 9:50 PM ET - PR #22 blockers fixed (Claude)
claude/calendar-engine 211c6ce: Codex's 7 blockers fixed (see CURRENT_WORK.md), latest main merged, permanent tests in test/calendarReview.test.ts. 855 tests, build passes, preview success. Not deployed; waiting on Codex's final review, then George.
Separate: claude/nav-pos-theme b5c8d54 (POS under Today in the sidebar; Night mode switch at the foot of the sidebar, out of the profile menu), go-live card posted to George.

## 2026-12-21 · Codex · Review handoff
Published only the encrypted validation file on review/show-patterns-50 at 75dc12e, based on #26 ab97485. Verified remote round trip byte-for-byte and offline Vitest pass. Live comparison pending in an authorized local environment. Do not merge the branch or commit decrypted data, results or credentials.

## 2026-12-21 · Codex · Calendar UI review
[Daylight](https://dispatch-git-review-calendar-polish-demo-ghunt.vercel.app/) · [Night](https://dispatch-git-review-calendar-polish-demo-ghunt.vercel.app/night.html). Fictional records and isolated demo actions only. #29 d3345ef targets #22. #30 1fe1b59 is the demo build only, never merge. Both Vercel checks passed. Five focused capacity and movement tests passed. Chromium checks on desktop and 390px in both modes covered view changes, length changes and Undo, with conflict previews on desktop. No production deploy or live sync test. Remaining work is Claude review, integration with latest main after #22 and George's approval.

## 2026-12-22 · Codex · POS household review
[Daylight](https://dispatch-git-review-pos-workspace-demo-ghunt.vercel.app/) · [Night](https://dispatch-git-review-pos-workspace-demo-ghunt.vercel.app/night.html). Review #32 f4f9a70. #31 622e17d is the isolated demo only. Never merge it. Fictional households, simulated calls and AI, local edits only.
 
Verified 28 focused tests and both Vercel builds. Exercised filter by insured, collapse, reveal blanks, service links, save note, dialer simulation, list search and household navigation at 360–2150px across the two themes. Preserves #28 typography. Please review active-call behavior and mobile keyboard flow in authenticated staging before release. No changes to number selection, disposition routing, storage or AI provider. No production deployment by Codex.

## 2026-12-22 · Codex · Calendar refinements
Retargeted #29 to main and integrated c892c67 in bfdd530. Phone summary now groups three scheduling counts above four results. Narrow overlapping cards show start times when tall enough. Refreshed fictional preview #30 at 1f320b8 (never merge). 60 focused tests passed. Local Chromium covered four views, keyboard selection, length changes, Undo and conflict warnings from 360 to 2150 px, plus desktop drag, alternative openings and cancellation in both themes. Live Google sync and outbound reminders untested. Pending Claude review and George approval. No production changes.

## 2026-12-22 · Codex · Show Patterns validation
Truckers only per George. #23 3e85ea1 targets main, #26 0359508 targets #23, demo-only #27 7a87a8a. Vercel checks green. 33 focused tests and local browser checks (360–2150 px, light and dark). Delayed transcript and scope checks use mocked storage. No paid inference, real-data rerun, team validation or production changes. Revalidate saved row matching and client read-back with manually labeled Truckers calls before enabling. The existing encrypted offline test is unchanged and its prior request settings should not be used as evidence of current accuracy.

## 2026-12-22 · Codex · POS prior decline
PR #32 6c19720 and fictional demo #31 42fd248. Prior declines now open the affected policy and are counted separately from lapses. Pending, withdrawn and declined records do not establish the displayed client-since date. 29 targeted tests plus six-width workflow and visual card checks in both themes passed locally. Re-review the delta from f4f9a70 before release. No production writes.

## 2026-12-22 · Codex · Calendar refinements
HOLD #29 for recheck. 14940a1 limits confirmation marks to Booked, Confirm and Confirmed. Both new tests failed before the fix, all 62 focused tests passed after. Verified Week, hover, accessible label and Month locally in light and dark. #30 b52293a adds a fictional Called into entry on Dec 14 at noon ET for Isla Hayes. No engine changes. Optional reschedule timezone note remains separate.

## 2026-12-22 · Claude · Calendar refinements released
#29 (14940a1) squash merged to main as cf02171 and deployed to production by Vercel (dpl_9BRjDMLP1gAfGEQKwMGgwcxFEe2c), authorized by George. 871 tests passed, production build passed, type check shows only the known test/nonEnglish.test.ts error. In the demo, Eastern in daylight and Central at night: move, conflict warning with nearby openings, cancel, resize, Undo, confirmation cleared by a move and restored by Undo, reminder times following the move. Team blocks are read only in code; the demo has none to exercise. On www.dispatchdialer.com, read only: /api/version returned the new deployment, week, day, month and list opened with existing appointments, both themes rendered, Google Calendar showed synced at 9:40 AM, no page errors. No appointments changed and no reminders triggered by hand.

## 2026-12-22 · Codex · POS integration
- PR #32 77f79a1 synced with cf02171. Primary policy and household navigation, per-person totals across years, separate accidental benefits, billing detail, decline vs lapse in cards and brief, mobile and keyboard protections, all-source ALP today. #31 a6c8c84 is fictional preview only. Never merge it.
- George confirmed equal production credit across Truckers, Hardcards and POS. #33 0df7046 applies all-source defaults and reconciles Results drill-downs. Standard and Trial eligibility unchanged. No phone script terminology in POS labels.
- 31 POS tests, focused type checks and simulated Chromium interactions in both themes. Six board and reporting tests passed. Full repository verification and review pending with Claude. No live calls, data changes or production release.

## 2026-12-22 · Codex · [Dispatch restart guide](DISPATCH_HANDOFF.md)
George reports #33 shipped. GitHub confirms merge 1190d83 on main. #32 held at 77f79a1. Claude found the desktop household column collapsing at 100% and 67%. Reproduce in the real shell and coordinate the CSS fix before recheck. Optional policy flags and AI questions are an open decision. See the guide for the latest review, sample expectations, #23 vs #26 evidence and parked #4. Added approved POS and ALP rules and linked the guide from PROJECT_CONTEXT. Docs only, no app edits, production operations or live customer tests.

## 2026-12-22 · Codex · [POS #32](https://github.com/ghuntailife-commits/trucker/pull/32) · Desktop fix ready for re-review
**HOLD · Claude Code re-review requested** on [b1e2b4ec4044eb13d4da687a1a4182759b7678c9](https://github.com/ghuntailife-commits/trucker/commit/b1e2b4ec4044eb13d4da687a1a4182759b7678c9) · [App preview](https://dispatch-git-review-pos-workspace-ghunt.vercel.app/). Merged main 1190d83 into #32 and applied width 100%, border-box and min-width 0 to .root in app/ui/posWorkspace.module.css. No migration. Service review and Questions to ask unchanged pending George’s decision. #31 is an older sample only.

Chromium with repository styles and simplified synthetic shell markup (639px intrinsic header fixture) measured 782 / 842 / 1266 px main columns at 1440 / 1500 / 2150 with sidebar open. At 360 / 390, 340 / 370 px unchanged. Both themes and sidebar states checked, sample premium stayed together. Full checkout unavailable here. Claude to run npm test, npm run typecheck and npm run build, verify the actual app at 100% and 67% zoom, phone, keyboard, dialing simulation, notes, and POS vs Results totals. No live outreach or release.

[Vercel preview check](https://vercel.com/ghunt/dispatch/CfxNGgCphzSSpHa5Ta4xUJbaFZpV) passed. Verified both parents are ancestors and only the seven POS files differ from main. No merge to main or production changes.

## 2026-12-22 · Codex · #32 POS readability and policy flags
**HOLD · Claude Code final review requested** on [c776f7734ce0b4624d78b2084616cc14f2918cb0](https://github.com/ghuntailife-commits/trucker/commit/c776f7734ce0b4624d78b2084616cc14f2918cb0) · [App preview](https://dispatch-git-review-pos-workspace-ghunt.vercel.app/). Includes main 1190d83 and width fix b1e2b4e. #31 is stale and demo only.

Removed standalone Service review, its navigation and the fixed Questions to ask block, including for cached briefs. Kept policy status and inline flags visible on collapsed cards. Preserved AI cautions, billing, referrals and household editing. Improved spacing, responsive insured cards and premium readability. No migration.

26 focused tests passed. Scoped TypeScript passed on the workspace component and POS test dependencies. Chromium checked isolated React overview markup with synthetic records at nine widths from 320 to 2150, two themes and both sidebar positions. Mock brief retained its caution without standard questions. Full app checkout unavailable here.

Claude to run npm test, npm run typecheck and npm run build. Check full shell at real 100% and 67% zoom, long names, multiple insureds, policy details, flags, cached and fresh mocked briefs, keyboard, mobile and both themes. Regression check totals, declines vs lapses, notes, referrals, dialing simulation, dispositions and all-source ALP. No real outreach, production writes, merge or release. George decides release.

## 2026-12-22 · Codex · Results #23 and POS #32 handoff
**Draft for Claude re-review** · [00e87df](https://github.com/ghuntailife-commits/trucker/commit/00e87dfed9ed967877d238f459b20d354b59d0c0) · [App preview](https://dispatch-git-review-show-patterns-ghunt.vercel.app/)

Integrated main ac38157 including #33. Show Patterns stays Truckers-only. As a conservative proposal, hide text comparisons and exclude them from the ranked gap if even one matched booking lacks a reliable start or unique number. Show usable counts for shows and no-shows. Keep call comparisons. Exclude incomplete final-two-hour windows for early results. No start inferred from the outcome. No live processing or release.

15 focused tests passed, including #33 ALP checks. Scoped TypeScript passed with mocked provider imports. Isolated Chromium at 360 and 1440 px with synthetic missing timing showed the coverage notice and no horizontal page overflow. Claude to verify timing and phone exclusions, timing coverage in real workflows, all-source totals, full suite, typecheck and build. Evaluate whether the proposed all-or-nothing suppression is too broad. #26 remains separate and disabled.

[Vercel preview check passed](https://vercel.com/ghunt/dispatch/DpmyTPne6rZJJuYTzy5JXVcykjJR). #26 still at 0359508. Both overlapping files merged cleanly in a local dry run only. No rollout. Claude passed #32 c776f77 on 1190d83 with 883 tests and build, known nonEnglish type error, no real calls or live AI. New main ac38157 changed admin and global styles, so verify integration before George authorizes release. Minor follow-up for Declined in import preview. No production action by Codex.

## 2026-12-22 · Codex · Results, Coaching and Impact intake
Codex scope on #2 only, CURRENT_WORK.md, BUSINESS_RULES.md, DISPATCH_HANDOFF.md and DEVELOPMENT_LOG.md. George approved the split between Results analytics and personalized Coaching. Feature implementation and release still pending. Next investigate the assigned POS list export or approved capture options. No Impact credentials or customer records in the handoff.
Inspected main ac38157. 15 existing POS tests passed plus a synthetic probe. A repeated policy number with a different plan silently kept its first version. A new insured at another address sharing a phone was attached to the existing household. Next Claude to review matching and batch reconciliation, Codex to design exception review. Export, API and approved capture availability unverified. No live import or deployment.

## 2026-12-22 · Codex · Three independent reviews on 88bc15c

- [#34 Impact helper](https://github.com/ghuntailife-commits/trucker/pull/34) f1d1127. George confirms agency approval for automation. User starts each fortnightly batch. The Chrome extension checks the assigned Me inbox, walks POS records sequentially, then offers to fill an empty Dispatch import dialog for human review. No auto-save. Five tests and simulated browser flow passed with synthetic pages and mocked Chrome APIs. Claude to verify scope, conflicting versions, shared-phone matches, decline labels, preservation of edits and opt-outs and Undo. Native permission prompts, session expiry and field parity including riders require a controlled pilot before broad use. No live import.
- [#35 POS List](https://github.com/ghuntailife-commits/trucker/pull/35) 75bca8e. [Preview](https://dispatch-git-review-pos-list-ghunt.vercel.app). Five grouped columns, stacked phone rows, quick filters, saved view restored on reload. Keeps the shipped household page and work order. Focused tests passed. Isolated Chromium with fictional records at 320/390/1100/1280/1500/2150px checked overflow, theme switch, filter, search, open, back and reload. George to review visual density. Claude to check full app navigation, zoom, metrics and the full suite.
- [#23 Show patterns](https://github.com/ghuntailife-commits/trucker/pull/23) 2aeb179. [Preview](https://dispatch-git-review-show-patterns-ghunt.vercel.app). Unambiguous booked starts accepted from one hour early through 72 hours late. Text comparisons require at least 80% usable in each outcome group and at most ten percentage points apart. Show counts. Suppress unrelated contact-list notice. 17 focused tests, scoped typecheck and isolated 360/1440px light and dark checks passed. Claude to re-review. Keep #26 disabled. Its dry-run integration showed a conflict near the timestamp guard. Preserve both the revised guard and logIndex when refreshing #26.
- No production actions. Full suite and release approval still outstanding for these drafts.
- Vercel preview builds succeeded for all three revisions. The web build does not exercise the unpacked Chrome extension.

## 2026-12-22 · Read-only Impact sample and POS list screenshots

George requested a few real policies without saving. Tested the visible inbox selection, extraction boundaries, grouping and plan-row rules in browser memory against two assigned POS entries. Five visible policies (two primary, three associated), all 11 plan rows matched the visible tables. One Impact notice about additional policies routed to a different office was retained. Count only visible records. No real records transferred to Dispatch or stored in the repo. This was a partial test, not an installed-extension run. Direct navigation returned to the inbox once while normal link clicks worked. Verify background-tab navigation, delayed loading, permissions, every parsed field and duplicate handling before a batch. Recommend a limited test mode without transfer and a clear count of office routing notices. No production changes.

George wants screenshots as the default for Dispatch UI reviews. Delivered #35 at 100% and 67% equivalent using fictional data on a 1500 × 960 canvas.

## 2026-12-22 · Codex · POS List and Impact validation

- #35 701d703. Active insured names and distinct owner and payer roles from insuredBriefs, whole life and term with accidental separate, callback/appointment/not-called badges. List life total includes qualifying rider coverage per insuredBriefs. Household base coverage remains a distinct metric. 41 focused tests, six Chromium widths, Vercel preview passed. Screenshots at 100% and 67% equivalent use 12 fictional households. Claude to recheck totals and role defaults, George to review screenshots.
- #34 bfa62ed. Test first 2 visible POS entries reads only the first page sample, discards text and has no transfer path. Additional-policy notices surface by entry position. Six tests and Chromium harness passed. An isolated local run with simulated Chrome APIs, fictional Impact pages and Dispatch’s PosImport in a test dialog reached Read policies with 5 policies for 2 households and 11 input plan rows. Canceled with zero save clicks. Prior live DOM check was separate. Native Chrome installation and permission prompts remain unverified. No actual policy transfer, save or deployment.
- Next for Claude on George’s PC with George authorizing local installation. Build #34 and load tools/impact-import/dist in Chrome. On page one under Me use Test first 2 visible POS entries only. Verify detail navigation including redirect handling, routing notices and counts against visible policy tables. Report aggregate counts only. Test the optional transfer prompt separately with synthetic records in an isolated environment. Do not run a full live batch or save.

## 2026-12-22 · Claude · Review of #34 and #35
#34 bfa62ed HOLD: Impact redirects detail pages opened without a referrer, and one household with an issued plus pending copy discards the whole batch. Real two-entry parser comparison: 5 policies, 11 plan rows, 275 values, 0 mismatches. #35 701d703: 883 tests and build pass, small corrections, plus two shared owner and term classification fixes. Details in CURRENT_WORK.md. Both returned to Codex. Nothing merged, deployed, imported or saved.

## 2026-12-22 · Codex · Claude re-review requested

- [#34](https://github.com/ghuntailife-commits/trucker/pull/34) 55c61f8b4d8de0d191d530041eeaa4fd96ec9bf0 stays on HOLD. Temporary tabs load the assigned inbox before same-origin detail navigation. Redirects surface a reason. A marked later pending duplicate with matching policy and insured is omitted. Other conflicts and plan-table count mismatches hold the affected entries and linked copies by POS position. Zero eligible records disables transfer. Build and nine tests passed against #34's own parser. Isolated Chromium with mocked Chrome APIs reproduced referrer enforcement, redirect, marked pending repeat, malformed rider exclusion, protected preview, cancellation and no save. Claude to repeat native tests before George runs only the two-entry sample. Expected for unchanged first two entries is 5 policies, 11 plan rows and one routing notice.
- [#35](https://github.com/ghuntailife-commits/trucker/pull/35) 56115fb9b2cb56e3c1e6dd2b8af96280a98631ee. Corrected missing-number status, responsive stat dividers, reload after opening a list row, active life hero excluding accidental, main banner owner fallback and unrecorded payer. Unverified plan codes including STRC10FN are flagged and excluded from life totals. The available underwriting manual did not confirm the STRC prefix. Obtain an AIL product code reference before treating it as term. 43 tests passed in the focused workspace run, scoped TypeScript check passed and six Chromium widths from 320 to 2150 verified strip alignment, missing numbers, filters, opening, keyboard and reload. Claude to rerun the full suite and check coverage classifications. No merge, production deployment or customer import.

## 2026-12-22 · Codex · Current review queue after Spotter #36

Main 906282b includes #36. George's screenshot reports the release and Vercel shows success. Compared with main, #23, #34 and #35 each lack only the new Spotter commit and do not touch its four files. All three revision preview checks passed. PR descriptions on #34 and #35 now identify the corrected commits. No source branch moved.

- Claude to re-review #34 55c61f8 instead of bfa62ed, #35 56115fb instead of 701d703 and #23 2aeb179 instead of 00e87df. See prior test notes. #34 remains on hold for native Chrome testing. No live transfer or save. #26 stays disabled.
- READING ICM is already linked. Read-only check matched 6 of 12 Drive IDs to stored Spotter sources with usable text. Six pending, no reported sync error. Recheck after Check now or the morning sync. Confirm actual stored IDs before relying on answers.
- Claude backend follow-up for #36 in src/arc/folders.ts · syncFolder currently catches readText failure as empty text, then records the modified time for results shorter than 40 characters. A failed read can therefore stop retrying until the file changes. Separate transient errors from confirmed empty files, leave failures retryable and surface them. No evidence of this failure in the six pending guides. No production changes by Codex.

## 2026-12-22 · Claude · Re-review of #34 55c61f8 and #35 56115fb
#34 passes for George's no-save two-entry test (885 tests, build, real extension with made-up pages); two holds to refine before a batch. #35 HOLD: LWLR and RWLR whole life codes drop out of life totals and posNames.test.ts fails (886/887). Details in CURRENT_WORK.md. Nothing merged, deployed or saved.

## 2026-12-22 · Codex · Parallel work ready for Claude

- #26 a746116ece351b0101694a32257f6dae99f54c01 on review/show-insights. Production stays off. Separate client read-back and agent recap counts and evidence, exclude unknowns per behavior, reset consent on size changes. Two unit tests and isolated Chromium at 360/1440 in both themes passed with fictional data. No live AI or customer data. Claude owns server allowlist, consent validation, speaker evidence, retry safeguards and updating #26 against #23 while retaining logIndex and late outcome guard. Preserve independent release of #23. No pilot approval.
- #35 2f7f7b9ffe14b049bfdfa275cda9fe7acd6228cc. L/R whole-life families restored, partial payers labeled separately. Original posNames test unchanged, priority fallback retained separately from recorded payer labels. 50 focused workspace tests and six isolated widths passed. Claude to rerun full suite, build and totals. STRC10FN stays unclassified pending carrier evidence.
- #34 56b8adf8104325554bb3038b5247ee1a60f65acf. Compare midnight and two-digit DOB formats on marked pending duplicates. Reciprocal pages must have identical policy sets and matching policy fields. 12 tests and mocked extension browser flow passed. Recheck actual native behavior and banner-only owner preservation before any batch. No live transfers or saves.
- Today baseline on main via #9, #14 and #16. One pass bar, queue details, call context, active number and keyboard work. Proposed next review is next eligible contact and reason, keeping existing selection rules. No Today code change. No merges or production actions.

## 2026-12-22 · POS #35 acbb08c · Claude re-review
George confirmed STRC10FN is 10-year renewable and convertible term. Count active coverage as term and life, exclude inactive amounts. Exact code only. Supersedes earlier uncertainty. Implemented at acbb08c06aca0f4b2dda7a3dbb8c77a0f4916cdb. 51 focused workspace tests passed, including inactive policy exclusions and unknown variants. Recheck against main f3740d8, where #23 has shipped. #26 stays disabled. No release authorization.

## 2026-12-22 · Claude · Re-review of #34 56b8adf and #35 acbb08c with AIL's plan code list
#34 passes and is ready for George's no-save two-entry test. #35 passes 904 tests; add AIL's term and older whole life code families before release (live counts nearly all term codes as whole life). Rule and results in CURRENT_WORK.md. Nothing merged or deployed.

## 2026-12-22 · Claude · #38 POS import safeguards
Draft 5be1377. Repeat imports keep agent corrections; a shared phone or address alone no longer joins families; Do Not Call numbers left off; Save rechecks current contacts. 910 tests, build pass. Not merged or deployed.

## 2026-12-22 · Claude · Today backend contracts (Priority 6)
Draft PR #39 at 9905cff: `TodayRow.reason` + src/today/contracts.ts for Codex's Today redesign. Read-only; same rows and order as main (34,179-row randomized check). 910 tests, build pass. Proposals for the `line` memo move and on-screen caller ID wait on Codex / George. Nothing merged or deployed.


## 2026-12-22 · Codex · Today draft #40 · f9d4c72
Built compact and full table modes, surfaced configured goals, current-number history, next queued contact and next meeting. Isolated Chromium review with fictional data and simulated controls at widths 390, 768, 1100, 1200, 1366, 1500 and 2250. Checked row selection, sort retained across view change, schedule focus, no page overflow. Narrow layouts scroll inside the queue. Screenshots use simplified header and 1500×960 at 1x and 2250×1440 at 2/3 scale. No live calls, saves or full local app test. George reviewing screenshots. Claude to verify integrated build, auto-dial, priority/quiet hours, sorting, resizing, backup numbers, notes, briefs and dispositions. No release authorized.

## 2026-12-22 · Claude · #26 AI conversation analysis (Priority 2)
Draft dcd75a7 on main f3740d8: separate booking behaviors, evidence checked in code, server eligibility checks, one retry, saved results, per-agent list, validation suite (25 made-up calls, 61 planted wrong answers), Coaching contract. 1,010 tests, build pass. Off in production. No live model run, so accuracy is unknown. Nothing merged or deployed.

## 2026-12-22 · Claude · AIL policy dictionary (Priority 1) · PR #41 99a62d3
Read George's AIL plan abbreviation list: 129 pages, a Google Doc of OCR text (same as its text layer; spot-checked pages 60 and 83 as images; math-symbol spans on 8 pages rebuilt). Extracted 2,800 rows: 2,489 plan codes, 2,785 abbreviation mentions, 2,254 unique plan abbreviations (531 duplicates consolidated) plus 34 glossary terms = 2,288 entries. Rows read cleanly 1,989; partial 259; stacked/side-by-side 176; unbalanced 59; abbreviation or code only 317. Verified 1, documented 439, extracted 1,651, needs review 197. 2 conflicting (TL10, PUANNF). The list covers plan codes only: no riders list, billing modes, statuses, requirements or nonforfeiture options. Spotter answers "what does CODE mean" from the dictionary with no AI call; POS brief codes come from the dictionary when known. 913/913 tests, build passes.

## 2026-12-22 · Codex cross-review
Main f3740d8. #35 5c0a44d (28 tests), #26 f65e3a0 (111 passed, 1 skipped), #40 6cd964d (3 tests). Automatic preview checks green. #26 stays disabled. #38 HOLD for DNC and ambiguous matching. #34 no-save two-entry pilot pending. #41 historical baseline test conflicts with #35, Select Life pending. See CURRENT_WORK.md for Claude reproductions and extraction timing, docs/ail-reference-ui.md for the proposed UI. No production action.

## 2026-12-22 · Codex · AIL reference #42 af647ef and Impact phone clarification
Draft review/ail-reference stacked on #41 99a62d3. Lazy POS plan hover/focus, tap for source, local code/form search, Spotter rail and drawer, import preview. Source-only, no calculation, AI or save changes. 16 focused tests, strict component typecheck, isolated Chromium fictional POS desktop 100%/67% and 390px, day and night, synthetic import preview exited without saving. Full Spotter and joint #35/#38 integration still due. No release authorization.

## 2026-12-22 · Claude · Today #40 review + #43 line move
#43 4879b86: exact move of the dialing line into src/today/line.ts, same order and objects as f3740d8 on 18,000 random cases. #40 6cd964d with #39 and #43: 921 tests, build pass, auto-dial follows Up next in the demo. No blockers, 3 nits. Nothing merged or deployed.

## 2026-12-22 · Codex · Today round two #40 96cea89
Draft against f3740d8. Appointment countdown using Dispatch clock, callback times, grouped queue tools, selected contact, History jump, paired Call and Text, clearer numbered results. Auto-dial order, line memo, shortcuts and backend unchanged. Fictional 100% and 67% screenshots for George. No release approval.
Five focused tests passed, helpers typechecked. Isolated Chromium sample with simulated header and list controls at eight widths (360–2250), light layout and dark interactions, History and schedule focus, table toggle, sorting and selection passed. Narrow tables scroll internally. Claude to verify full app with actual list controls, active and backup calls, auto-advance and #39 parity before any release.

## 2026-12-22 · Claude · #26 fixes after Codex review
c1ab049: one claim per phone call, requests counted before sending, every household number checked, call time over delivery time, contradictory evidence refused, coverage check without a cliff. 1,112 tests, build pass. Off in production, no live model run, nothing merged or deployed.

## 2026-12-22 · Claude · #38 fixes after Codex review
7b14749: wrong-number marker, opt-outs on every household number, unclear matches go to the agent, name and ZIP alone never join, Save checks destinations. 939 tests, build pass; 945 with #34 and #35. Nothing merged, deployed or imported.

## 2026-12-22 · Claude · #41 0e3b4f7 and reviews of #35 5c0a44d, #42 af647ef
#41: fixed baseline comparison test, OCR matches separated from exact, no product type from comments, Select Life held. 916/916, build. #35 + #41 + #42 on main: 925/925 and build after rebuilding #35's index (term 290). #35 vs #38 7b14749: app/ui/pos.tsx conflicts. No merge, deploy or production change.

## 2026-12-22 · Codex · POS, evidence and Today cross-review

Base checked f3740d8. Draft updates only. No merge, production change, saved Impact record, external call, AI enablement or paid validation. Focused local checks with fictional records and mocked providers. GitHub reported successful preview checks for the four revised heads.

- #38 d23b34f (from 7b14749) HOLD. Visible radio choices with addresses and policy IDs, amber wrong-number indicators, red opt-out labels, highlighted changed destinations. 39 tests and original probes passed (other-contact opt-out, ambiguous order and changed target, name + ZIP alone, refresh with Impact DO NOT CALL). In isolated Chromium, selection enabled Save and leaving the only item out disabled it. Cancelled. Checked 1500/2250, phone 390, both themes.
- #35 d63ef4c HOLD. #41 0e3b4f7 index regenerated and checked, 290 term proposals, 14 senior, 22 held, 0 activated. FP and RSET-S removed. STRC10FN remains term. 28 tests passed. #38 ships first or together. Claude to keep #35 list wrapper plus dnc={dnc} at BOTH PosImport sites. #42 touches adjacent imports and policy preview. Keep both imports, #42 plan reference cell and #38 phone and choice cells. Local composition only, 88 focused POS/dictionary checks including original probe plus 12 #34 tests passed. Picker passed in combined fixture.
- #26 a80316f disabled. 240 passed, three expected failures, private validation skipped. Original mock duplicate event, extra POS number, old call = 1/0/0 sends. Seven evidence checks corrected, 59-word sample at 89/90/91s all ok. Four skip reasons grouped by count and original call positions. Claude: fix the three it.fails in test/showEvidence.test.ts and convert to normal assertions. “Six is fine, just not Tuesday” and “Yeah, I'm stuck at work then” wrongly count as agreement, “I will be there, just not at six” as a promise. Coverage remains estimated, including gaps at start/end. Two billable sends remain possible on retry or lost saves. No live validation.
- #43 4879b86 exact line extraction reviewed against main including memo inputs/dependencies, 18,000 randomized cases. #39 9905cff, #40 96cea89 and #43 together only. Keep both sets of page imports. 23 focused tests (10/5/8). Rechecked isolated Today 360–2250, selection and sort persistence, navigation, dark mode. Narrow tables scroll internally. Optional sort hint for name/dials, reason copy and repeated next contact deferred during integration. Claude to verify integrated application before George decides.
- #34 56b8adf unchanged. 12 fictional tests passed on own parser too. George's native two-entry test pending, preview only.
#42 347caec consumes #41 0e3b4f7. See CURRENT_WORK.md for the new #38 same-household DNC blocker and dictionary follow-ups.

## 2026-12-22 · Claude · #26 evidence and second-charge fixes
7b42401: Codex's three failing examples corrected with nearby cases, and a call that may have been charged is never resent on its own. 1,193 tests, build pass. Disabled, no live model run, nothing merged or deployed.

## 2026-12-22 · Claude · Group A Today RC 14c1142
#39 + #40 96cea89 + #43 combined on f3740d8: 923 tests, build pass, 27/27 browser checks, screenshots at 100%/67%, day/night, laptop folded, phone. PASS, waiting for George's release OK. Nothing merged or deployed.

## 2026-12-22 · Claude · Group C POS candidate 914e5a9
#38 d23b34f + #35 d63ef4c + #41 c6eba00 + #42 347caec + #34 9cb1697 on f3740d8, plus regenerated ailIndex (hold 20) and declined-vs-lapsed footer fix. 970 tests, 13 extension tests, build pass. CONDITIONAL: waiting on #38 same-household opt-out fix and the #34 two-entry test. Nothing merged or deployed.

## 2026-12-22 · Claude · #38 fdda01c and #34 9cb1697
#38: Do Not Call is one rule for every call and every agent, checked on the server without exposing contacts. #34: the two-entry test reaches the Dispatch preview, and an interrupted batch can resume. 970 tests with #35. Not merged or deployed. The correction of a mistaken opt-out is a written proposal only (docs/opt-out-corrections.md on #38).

## 2026-12-22 · Claude · Group C candidate ce3394b PASS
#38 fdda01c + #35 d63ef4c + #41 c6eba00 + #42 347caec + #34 9cb1697 on f3740d8, with regenerated index and declined fix. 995 tests, 13 extension tests, build pass. Waiting for George's release OK. Nothing merged or deployed.

## 2026-12-22 · Codex · Release preparation #44 and #45

Opened #44 (14c1142, Today) and draft #45 (ce3394b, POS) on f3740d8. Vercel successful on each. Locally combined shared files without conflict, 12 focused suites 146/146, importer 13/13, AIL index check passed. Full suite/build results from Claude are per candidate only. Verified #35 payer fallback correction. Hold POS for opt-out failure and initial registry readiness review. Extension pilot multiple-tab fix separate from repository batch build. No deployment, data changes, live calls or AI activation.

## 2026-12-22 · Codex · Today #44 release and POS handoff

George approved #44 only. Squash merged 14c1142 into f3740d8 as f2d1528eeebcb164a7362ecd33e3b700e9966266. All 12 files match. [Vercel production deployment](https://vercel.com/ghunt/dispatch/7mf6HSnu3JahMSnf9wJ6Jp18sx82) successful. Confirmed signed-in Today on www.dispatchdialer.com shows Next in queue, Full table and Up next. 101 focused tests passed locally with pending POS changes. No live calls, policy writes, migrations or AI activation. #45 remains draft ce3394b awaiting the corrections in CURRENT_WORK.md and fresh review.

## 2026-12-22 · Claude · Group C candidate 4e63ecd on main f2d1528
Rebuilt on main after Today #44. No conflicts. 1018 tests, build pass. Do Not Call blocking checked on Today and POS. Waiting for George's release OK. Nothing merged or deployed.

## 2026-12-22 · Codex · Chrome installation and #26 independent review

Draft PR #46 659e95b on #45 4e63ecd. Store UI hidden without an assigned ID. 150 focused tests, scoped TS and five local layout runs with simulated Chrome replies passed. Native local worker check timed out in headless Chromium. Real listing, full extension installation and permissions still unverified. No publication. #26 7b42401 independent HOLD: 306 passed, one private validation skipped, six new synthetic diagnostic probes. See CURRENT_WORK.md for alias double-send, old POS number, evidence and coverage findings. No paid calls, production changes or private validation. Prior 50-call run logged at $0.55, revised cost unknown.

## 2026-12-22 · Claude · #38 ca27752 and #34 0822529
#38: outbound calls need a clear Do Not Call answer on every path (George's rule); failure or an unfinished list blocks and offers Try again. Known effect: while the database is down nobody can call out of Dispatch. #34: extension 0.3.0 finds the one open Import policies box across tabs, windows and both addresses. With #45 60fd9e1: 1043 tests, build pass, 18 extension tests. Fictional data, no calls, no saves, nothing deployed.

## 2026-12-22 · Claude · PR #45 candidate 3288a1d PASS
#38 ca27752 + #34 0822529 folded in; payer label 43bf29d, paid-up 727fe01, #41 4fd547a. 1043 tests, 18 extension tests, build pass, Today harness 27 pass, POS screenshots incl. phone. Waiting for George's release OK. Nothing merged or deployed.

## 2026-12-22 · George approved 14 senior codes and retained POS dispositions

[PR #47](https://github.com/ghuntailife-commits/trucker/pull/47) 872d3e3 on #45 3288a1d implements the exact 14 approvals. Index check 290 term / 14 senior / 20 held / 14 approved. 104 tests in 6 focused suites passed. No POS buttons changed. Claude: include #47 in the candidate before the final validation rerun. No merge or deployment to main approved.

## 2026-12-22 · Codex independent review #45 3288a1d and 872d3e3

#45 HOLD. 171 focused tests passed on both 3288a1d and 872d3e3, 18 extension tests passed on the rebuild. Reviewed independently rendered fictional layouts, not original project files. Senior totals and warnings corrected in 872d3e3. CURRENT_WORK.md 10d8a59e documents paid-up billing, inferred owner, ambiguous extension tab and graded description findings. No deployment, live import or actual calls.

## 2026-12-22 · Codex · Chrome Web Store preparation

Prepared docs/impact-store-submission.md in ff0cc84. Draft only. Existing privacy page focuses on calls and texts. Waiting on agency publisher registration, corrected batch ZIP and reconciliation of #46 with #45, verified privacy disclosures and reviewer access before submission. No Chrome account creation, upload, publication or deployment.

## 2026-12-22 · Claude · #45 bd26a57 after Codex HOLD
Paid-up premiums, recorded-only owners, extension 0.3.1 tab check, graded wording; #47 senior codes in. 1046 tests, extension 19/19, build pass, Today 27 pass. Ready for Codex's release review. Nothing merged or deployed.

## 2026-12-22 · POS #45 deployed · c248791

Vercel reported success for main c248791499fe612f1c646ea28c22d6f76641f3a2 (https://vercel.com/ghunt/dispatch/5oHbvadAqRmAFoH2Q4jSu6rut9cV). George approved POS web only. Identical to bd26a57. Prior main f2d1528. No live agent session test or customer activity. Impact extension use and distribution held for reviewed 0.3.2 or later. No store changes or AI enablement.

## 2026-12-22 · Claude · Impact extension 0.3.2 · PR #48 91403ad
Strict tab check (only confirmed closed or left skips an unreadable Dispatch tab), Dispatch-Impact-Assistant-0.3.2.zip, end-to-end fictional pipeline test. 1048 tests, build pass, packaged ZIP 18/18 + 70-entry run. Ready for Codex review. Nothing merged, deployed or distributed.

## 2026-12-22 · Codex · UI audit and independent #48 review

Main remains c248791. No merges, production changes, distribution, real calls or imports. #26 deferred; store paused.
- PR #48 91403ad PASS at source for a supervised two-entry preview only. Rebuilt Dispatch-Impact-Assistant-0.3.2.zip, verified four root files against dist and unchanged permissions. Prior internal error and missing URL repros now send zero; 8 independent mock cases, 20/20 extension tests, Chromium harness using mocked APIs and 176/176 focused app tests including import pipeline passed. Original Claude ZIP was only pictured, not available to compare. Live Chrome Allow prompt and permission removal still need checking. No distribution or bulk import approved.
- #49 48eff23 Needs Number draft. Synthetic screenshots and isolated browser checks in both themes at 320/390/768/1280/1366/1500 and 2250 scaled to 67%. Queue horizontal overflow fell from 426px desktop and 1288px phone to zero. Selected contacts across a search export exactly as counted; hidden count shown. List changes reset selection and search; typed drafts survive. Checked CSV contents, empty search reset, sort, Find today, draft clear cancellation, review/back. Sheet sync and storage mocked. Preview build https://vercel.com/ghunt/dispatch/6YE5M78kCf9paeKv1a5fMQUqxkFy
- #50 ba52814 Phone draft fixes name queries matching every phone. 14 focused tests passed across priority, phone and search. Preview build https://vercel.com/ghunt/dispatch/4nMU8dQsUf8DuLnYdiGpUGBrKumr
- Proposed next audit: Phone missed calls/keypad and thread layout, Library handouts/filters, Team and Admin. No full authenticated audit yet. Claude review and George approval required before release.

## 2026-12-22 · Codex · AD&D and held POS entries

Draft #51 review/impact-033 @ 1d13834 based on #48 91403ad (main c248791). Preview build https://vercel.com/ghunt/dispatch/BvEf5ACTqRD8pBGGTxyCarJin7Ho. No merge, release, customer writes or live retry. George's original open assistant retains the accepted batch in memory. Do not close, reload or replace it. 
- AD&D and A70M-1YR both formats parse in shared policy.ts. Explicit dedicated AD&D codes from George's list shown separately from ADB/B2000 and excluded from life. No inferred benefit schedules for A71000, no benefit calculations from the examples. Malformed and conflicting copies stay held. Check code mappings with Claude.
- 0.3.3 retries numbered held lines copied locally from 0.3.2. Re-scan inbox index, exact unique normalized name at same position only, reject changed or ambiguous matches. Separate preview, no auto-merge. Compare across batches before saving. Dispatch parser compatibility check for AD&D/A70M-1YR. New folder for new extension, same permissions. Old assistant must stay open. Release web before transfer.
- 177/177 focused Vitest, 22/22 extension, mocked Chromium browser harness and six POS viewport/theme checks passed. Rebuilt ZIP contents checked. Separate isolated Chromium run with extracted bundle, mock Chrome APIs, fictional 294 entries, 175 POS, 26 requested, exactly those 26 detail URLs read, all 26 AD&D rows reached the updated Dispatch preview, cancelled. No real data retained. Only 3 sampled mismatch pages confirmed AD&D, other causes and pending conflict unresolved. Native permissions, full suite, live batches and cross-batch matching still for review.

## 2026-12-22 · Codex · #53 combined Impact candidate

Draft #53 review/pos-impact-combined 90bf477 on main c248791 brings #51 1d13834 and #52 433966c together. Use one candidate, avoid releasing both individually. Retained separate AD&D, ADB rider, other accidental and daily hospital amounts. New raw A71MRIFL + AD&D regression shows one policy, $400/day excluded, $40,000 accidental only, $5.94/mo, no repeat addition.
182 focused tests, 22 extension checks, index, 18 layout checks and Vercel preview passed. Local Chromium with simulated Chrome APIs and fictional records reached preview and cancelled for 26 targeted detail reads and separately 175 of 294 entries (418 synthetic policies sharing one identity, accelerated delays). First full run retried two URLs and yielded same count in assistant. No native permission or real save test, full repository suite still for review. Check WA70M and B2000 reference descriptions vs agency mappings. No production release or data writes. Preserve original unsaved batch. Prefer fresh full scan for cross-entry conflicts before any save. Keep original assistant open and untouched. Never treat entry counts as policy counts.

## 2026-12-22 · #53 live

George approved. Merged 90bf477 to main a180995f45a3ecaa48c67fa0bc453b1f618e49b0, zero file differences. Vercel success, verified add-v1 on the live www.dispatchdialer.com POS import dialog, cancelled empty. Previous main c248791. No real policy writes by Codex. Keep 0.3.2 open until the 392 original numbers have been reconciled to the 0.3.3 full rescan and save verified. Local offline number checker tested with fictional batches. Real counts and holds pending.


## 2026-12-23 · Claude · #26 f6e8a69
Codex's three findings fixed, name-masking crash fixed, main 47d4c9e merged. 1,591 tests, build pass. One authorized paid check on the owner's own calls: 41 analyzed, 9 skipped, about $0.52 of $3.00. No behavior ready for coaching. Labels fit only meeting length. Two behaviors are over the 20% unknown limit. Disabled.

## 2026-12-23 · Codex · Shared workflow and completed #26 cross-review

George selected Claude Code as primary UI/UX and full-stack implementer, with Codex as an early design collaborator and independent reviewer. [Workflow and handoff format](WORKFLOW.md) supersede the former frontend/backend split. Both assistants should coordinate through the PR and exact revision, preserve each other's work and leave release authority with George.

[PR #26](https://github.com/ghuntailife-commits/trucker/pull/26) at f6e8a69 on 47d4c9e remains **HOLD**. Original suite 1,591 passed and two private tests skipped. Additional synthetic challenge suite 9 passed, 20 failed. Local UI patch had 493 focused passes, two skips and clean typecheck. The two-ledger mock simulated $3.40 against a $3 cap while the file reported $1.87. No actual charges or production changes in this review. See [CURRENT_WORK.md](CURRENT_WORK.md) for findings 26-A through 26-E. Claude owns remediation. No app change in this documentation update.


## 2026-12-23 · Codex · Draft #64

8c50e63e on review/visual-checks from 47d4c9e. Eight files under scripts/visual-review only. Two unit tests passed. Local fictional Coaching repeat across six pairs had zero changed pixels. Checked bar counts and assignment cancel, offline report loading and zoom. A 2500px minimum page width forced a HOLD, including phone interaction failures. Six fictional Show Patterns views plus AI panel detail passed on a local working copy. Phone navigation smoke checked Results, Home, Today, Appointments and Contacts. Inspect possible clipping manually on the latter three. No full app suite or live verification for this tooling pilot. No paid run or production change. #26 remains HOLD.

## 2026-12-24 · Claude · #26 4f2928f
Codex's 26-A to 26-E addressed. 1,616 tests, typecheck and build pass at 0d557d8, then one CSS rule. Visual package from #64 passes 12 of 12 captures. No paid run or production change. Awaiting Codex's review. Disabled.


## 2026-12-23 · Codex independent recheck of #26 at 4f2928f
Typecheck passed, repository suite 1,616 passed and two private tests skipped. Unmodified cross26.test.ts 19/29 passed. Two failures are test assumptions. The old mock uses strict object identity for JSON containment, so implement nested containment for pos objects. Treat Already sent on duplicate ledger IDs as successful protection. With those two harness changes only, eight original evidence cases still fail. Additional tests below used fictional fixtures, mocked provider and temporary local files.

- **26-A** · showReviewStore.ts claim, route.ts. One send for changed words followed by a new ID 16 minutes later. Separately, post a valid call, mock a usable response, post the same coordinates with the same consent and again=true. Two usable answers, two sends and two reservations. One per POST. The normal batch UI never sets this flag. Expected a saved response even on this retry when version and revision match an existing successful reading. Test stale retries as well.
- **26-B** · showReviewStore.ts workedElsewhere. Give agent A a fictional Texas booking at 2025550114. Agent B only has a previous POS log row. Store its phone as 202 555 01 14, +1-202-555-0114, 202.555.0114 x12 or the plain digits with a trailing space. Each variant sent once instead of zero. Avoid filtering rows by exact strings before normalization. In showPatterns.ts traceNumbers, an unrelated POS contact with a different phone and a note labeled Policy number 202-555-0114 blocked the booking. Structured policyNumber alone correctly passed. The teammate POS on Texas test blocked with corrected containment.
- **26-C** · 50 duplicate pairs produced 50 sends and $1.87 committed with margin. Two handles with 100 distinct IDs stopped at 79 mocked sends, $2.9546 committed under $3. Separate directories remain independent. Repository tests cover concurrent processes, rejected live writes and debug logging.
- **26-D** · showAnalysis.ts. Fictional Friday 6 pm offer. Wrong agreements on “Sure, six pm is fine for a call but I need eight for the meeting”, “Yeah, just bump that by thirty minutes” and “Sure, Friday works at 18:30”. Wrong repeat for “Friday at six pm is my daughter's recital” (test uses curly apostrophe). Missed agreement with free from 5 pm onward, get off at five pm, shift ends at 5:45 pm. “Perfect, I finish work at four pm” followed by Friday at six missed confirm. Additional recap test, agent offers Friday six, client counters Friday eight, both explicitly settle Friday eight, agent closes on Friday six and promises the link. Citing just the last turn kept recap. Compare against the latest settled time, not any previous time. Explicit cancellation after the recap was also kept.
- **26-E** · Inspected supplied #64 package with exact before and after SHAs, including phone panel captures. Bias counts and gap note visible. showInsights.tsx billing text promises a single send and guaranteed save. Existing showAnalysis.test.ts covers an unsaved paid answer. Explain that sent requests can be charged even if saving fails, cached results are free and an intentional new request can cost again. Review the expanded text on mobile.

Keep moved contacts excluded pending a reliable historic ownership rule. No change to previous 22% and 24% unknown results. No live accuracy inference.

## 2026-12-24 · Claude · #26 060603a
26-A, 26-B, 26-D and 26-E from the 4f2928f review fixed, 26-C kept. 1,649 tests, typecheck and build pass. 30 new or changed tests fail on 4f2928f. Visual package 12 of 12. No paid run or production change. Awaiting Codex. Disabled.

## 2026-12-24 · Claude · Draft #66 AI Calibration
Proposal and fictional prototype at d79bed1, based on #26 060603a. 1,666 tests and typecheck pass at a7aab6e, build passes at d79bed1. Demo only, never merge. No server route, table, migration, paid run or production change. Awaiting Codex's design review and George's decisions.


## 2026-12-23 ET · Thread inventory

Indexed all 17 open PRs against main 1eadf74 and George’s Claude thread screenshots in [THREADS.md](THREADS.md). Recorded pending decisions, suggested destinations and the browser and Results build pause. No Claude sessions, PR states, app code, Drive files or settings changed. No release.


## 2026-12-23 ET · Codex inventory for coordinator audit §16

- Verified GitHub main 1eadf74, open PR heads and all 17 open numbers. No independent access to Claude conversation contents or scheduled task configuration. GitHub status alone does not verify production behavior.
- Retain review/dispatch-bookings-and-insights. Commit 7bf6471 is outside both #16 head 790ba11 and main. Main has a reminder stack, but app/ui/bookingConflict.tsx, src/calendar/bookingCheck.ts and test/dispatchBookingReview.test.ts are absent under those paths. Check equivalents and remaining differences before retiring. No blanket merge.
- Available local-only work includes cross26.test.ts and review26/test/recheck26.test.ts (synthetic route, spending and evidence challenges), Show-Insights-UI.patch and scratch edits to audit/app/ui/showInsights.tsx and audit/test/showInsightEvidence.test.tsx. These target older heads. Reproductions are in the prior handoff. Adapt mocks to the new retry contract before interpreting results. Do not apply old patches over Claude's changes.
- The Production prototype is on GitHub at fc6adcb, with review captures saved separately. It was a reference for the existing Overview, not approval for a new tab. The 66% net figure is only a planning assumption. Results, ICM and cloud browser stay paused. No DNC rework patch or corrected 0.3.4 bundle verified in this workspace. Retain the relevant handoffs. Other devices and projects were not inspected.
- George already renamed the coordinator. No PR close, archive, deletion, code change, live verification or task configuration change authorized by this audit.

## 2026-12-24 · Claude · AI Calibration phase 1 (#73)

Built George's private review page after D6, as a draft that is off by default. Real answers are held on the server until his are locked, first answers are append-only, and notes expire after 12 months. Used five tables where the proposal said three, so notes can expire on their own and a call can't be reviewed twice. Left out readiness labels until Codex reviews the statistics. The walkthrough found that locking jumped to the next call, that Enter could re-press the page tab, and that one missing behavior was accepted when another was sent twice. All three are fixed. No migration, import, paid run, settings change or release.

## 2026-12-24 UTC · Independent checks · release HOLD

Codex returned T-008 (#65 mobile contact overlap), T-004 (#26 B/D exclusions and evidence) and T-005 (#66 D6 judged sample minimum) to Claude. See CURRENT_WORK.md and [synthetic test suite](reviews/CROSS26_060603a.md). Fictional data only. No app branch, live system, setting or release changes.

## 2026-12-24 UTC · Codex independent queue and Results research

See CURRENT_WORK for #4, #64, #69–72 and #74. #70 and #71 require changes. George lifted the ICM pause. [Read-only findings and design proposal](reviews/RESULTS_ICM.md). No release approval, no app edits on GitHub, no messages sent.

## 2026-12-24 UTC · Claude · Codex's corrections for #26, #66 and #73

Fixed 26-B and 26-D at the parser rather than by listing Codex's examples: spacing is collapsed before numbers are read, and a clause saying the offered time is taken is refused wherever a yes, a read-back or a recap depends on it. Readiness now counts only answered examples and rests only on a finished, blind, never-seen-before check. #73 has no official check and says its numbers are practice. No paid run, migration, settings change, merge or release.

## 2026-12-24 UTC · T-030 · Results research continuity · planning only

For Results, POS, ICM or policy research, read the [source directory](SOURCE_DIRECTORY.md), [policy lifecycle](POLICY_LIFECYCLE.md) and [Results plan](RESULTS_MASTER_PLAN.md). Record new locations, dates, evidence, exceptions and unresolved conflicts in the relevant shared topic before handoff. Keep private records out of GitHub.

George lifted the earlier research pause. ICM controls posted production. Arias notifications can be inaccurate. Check Impact Submitted Policies and SGA approval dates, AWS sales notes and Mobile Conservations → MODS/bulletins. Ignore Impact Rejected Banks. Impact Reports includes AP&P per George. Verify owner-supplied paths and remaining [decisions](RESULTS_OPEN_DECISIONS.md). No implementation, paid action, private data import or release authorized by this handoff.

## 2026-12-24 UTC · T-030 · George corrected the [policy lifecycle](POLICY_LIFECYCLE.md)

Submitted → AWS sales notes (initial underwriting review) → notes cleared → SGA approval → ICM upload → confirmed posting. Track gross and net from ICM. Banking or further underwriting can trigger MODS after upload, even a month after net credit. Keep open MODS visible independently of financial status. This supersedes the earlier timeline. Read-only verification next. Release HOLD.

## 2026-12-24 UTC · T-030 · Impact walkthrough · release HOLD

Read the [Impact field guide](IMPACT_FIELD_GUIDE.md), [Results V4](RESULTS_MASTER_PLAN.md) and [open decisions](RESULTS_OPEN_DECISIONS.md). Verified AWS filters and note history, personal versus management AP&P scope, cumulative first-year quality through the report close, mobile MODS and ARC reference locations. ICM governs posted production. Independent MOD follow-up may continue after netting. No private statements or individual figures in GitHub. Research and docs only. No policy edits, application changes, approval, merge or deployment.

## T-030 · Owner decisions before Arias review · release HOLD

George confirmed the $25,000 personal history test is career cumulative. The $20,000 monthly Standard ALP figure is a strategic ranking target only. The documented referral requirements remain enforced. Include private estimated compensation for the individual agent, clearly separated from actual ICM payments. Automatic Today tasks for open AWS sales notes and MODS are undecided. Do not auto-create them. See [delivery requirements](POLICY_LIFECYCLE.md) and [navigation proposal](RESULTS_MASTER_PLAN.md). Arias checks pending. No release or implementation approval.

## December 23, 2026 Central · T-030 · Arias walkthrough and lead cycle correction · release HOLD

Read [Results and Production V5](RESULTS_MASTER_PLAN.md), [Arias field guide](ARIAS_FIELD_GUIDE.md), [lead rules](POS_QUALIFICATION_RULES.md) and [open decisions](RESULTS_OPEN_DECISIONS.md). The January 2027 allotment is active from December 21. George confirmed October plus November production, POS already received, direct SA/GA/MGA credit for first-time VIPs and a 2027 VIP threshold of $6,000 net. The 2026 ranking credit was $5,000 per first VIP. The exact 2027 ranking amount remains to verify. Forecast, assignment, delivery, private compensation and ICM production are distinct. Preserve conflicting referral views. Recommend linked Results and Production destinations with one case history. Navigation is pending. No automatic Today tasks. Research and docs only. No instructions sent to Claude. Implementation, merge and deployment remain on hold.

## December 23, 2026 Central · T-030 · Production page and automation proposal · HOLD

George approved a distinct Production destination alongside Results, the single January 2027 combined period and the fixed $6,000 direct ranking credit for a first-time VIP qualifying in 2027. [Master plan V6](RESULTS_MASTER_PLAN.md) and [integration proposal](PRODUCTION_INTEGRATION.md) cover one-time matching, private earnings, review, duplicate protection and phased automation. Inspected main 1eadf74. Its POS manifest is 0.3.3. Reconcile the separately approved 0.3.4 ZIP before choosing a base. No code, live import or deployment.

## December 23, 2026 Central · T-030 · Phase 1 report and automation discovery · HOLD

[Findings](PRODUCTION_DISCOVERY.md). Reviewed active sessions, visible reports and delivery controls. ICM MTD 24/24 arithmetic checks across two weeks with a reproducible stale-body delay. One-agent Arias export acknowledged and weekly report setting already enabled. The 0.3.4 extension was reconstructed from its saved patch in isolated scratch and compared with the approved ZIP. Synthetic baseline tests 24/24 on original inputs, 24/24 on current 1eadf74 inputs. Two policy dependencies account for review.js drift. No unattended financial feed confirmed. No settings change, release, message, paid run or standing integration.

## December 24, 2026 Central · T-030 · Computer-off processing · release HOLD

George ruled out the Monday Arias summary. The supplied example used two cutoffs and a rounded production figure. Retire the earlier request to inspect a sample. No email permissions are needed. Dated assignments and rules on Arias remain separate.

Codex ran a [fictional delivery and processing experiment](PRODUCTION_OFFLINE_PROOF.md). All 28 tests passed, including timeouts, interrupted receipts, incomplete files and duplicate returns. A five-process replay produced identical results when rerun from the extracted package. This verifies local behavior with invented input. No actual delivery, application change, provider contact, paid run, infrastructure or live schedule. Verify provider options for ICM, then Impact. George retains approval.

## December 24, 2026 Central · T-030 · [Browser bridge and login assessment](PRODUCTION_BROWSER_BRIDGE.md) · HOLD

Codex separated Dispatch event and sales data, POS preview imports, Spotter reference sync and interactive report discovery. Compared a desktop extension, a self-run private Chromium worker and a metered service. Verified the pricing math and hypothetical prompt counts for 37,500 local calculator combinations. Browser idle timeout and provider login validity differ. No live browser or login test. No vendor agreement, account connection, schedule, application, production data, billing or deployment change. Next verify supported delivery or automation permission and decide whether to authorize a scoped observation period.

## December 24, 2026 Central · T-030 · [Three-day access study and Claude brief](PRODUCTION_ACCESS_STUDY.md) · release HOLD

Updated the same observation schedule at George’s request to seven checkpoints across three days ending December 27. Verified ten isolated synthetic deal tests again from the extracted package. Added the AWS questionnaire origin, safe handoff and staged milestones to shared documentation. Result of the sign-in study is pending. No new provider, production infrastructure, email, eApp action, settings change or launch.

## December 24, 2026 Central · T-030 · Agent workflow review · HOLD

Codex recorded the [manual process, source checks, display rules and independent review of #75](PRODUCTION_WORKFLOWS.md). The demo needs an isolated questionnaire checklist and a strict link to the open request. Synthetic cases also exposed mixed reporting periods, duplicate reversals, stale status and queue discrepancies. Independently ran the original local 28 processing and 10 single-deal tests, plus 13 checks on a separate offline walkthrough. These checks do not establish live access, export compatibility, rendering or authorization. No client data in the repository. No deployment, carrier submissions or live intake.

## December 24, 2026 Central · Separate [Dispatch sprint plan](SPRINT_2026-12-24.md)

Checked 16 open PRs and their heads against main 1eadf74. #72 moved from 440de51 to 21c8a3b. Its Calls change needs review with #69. Updated the thread map and stale task references. This is a coordination proposal through January 3, 2027. No new session, automation, feature edit or release.

## December 24, 2026 Central · T-030 · [Agency workflow decisions](PRODUCTION_WORKFLOWS.md) · HOLD

George identified AWS Policy Number under Submitted Date, confirmed questionnaire routing and chose Production with a Today notification. Home remains optional. A handled MOD may remain listed. Eight synthetic probes against #75 at 1814277 exposed duplicate and stale inputs in the queue. The separate fictional walkthrough passed 23 logic checks, ten WebKitGTK layout checks in two themes and interaction sequences on desktop at 100% and 67% plus 390 and 320 px. The preview models one current action per deal. Checked main 1eadf74. SaleRecord lacks a policy reference and spouse records share the contact and timestamp. FORMS_TO agrees with the confirmed destination, but the existing dialog can recall saved values. See the first-link test in the workflow guide. These checks do not verify the rendered PR, a real importer or live synchronization. No live contact or account changes.

## December 24, 2026 Central · T-030 · Codex · [MOD letters and delivery](PRODUCTION_DELIVERY.md) · HOLD

Verified the Print Letter control on a completed requirement, separate optional RT99 listing and pending-only ARC delivery restrictions. The letter format and submission behavior remain open. Fictional journal 33/33, PDF intake 7/7. WebKitGTK passed ten interaction sequences and ten layout checks in day and night at desktop 100%, 67%, tablet and two phone widths. A signature review stays counted. Independent proofs only. #75 remains at 1814277 against main 1eadf74. No app change, portal write, activation or release.

## December 24, 2026 Central · T-030 · Separate Claude sprint started · HOLD

**Production sprint — MOD letters and delivery** is active in the Claude DISPATCH project. It owns the isolated module and tests. Improve the Results page remains the sole writer on draft #75. Codex continues Agency discovery and independent review. On draft #75 at 1814277 all six [stale-row permutations](PRODUCTION_DELIVERY.md#independent-replay-check) produced two actions instead of one and put the cleared MOD first. Both controls passed and ICM totals were unchanged. Main 1eadf74. No live submission, activation, merge or deployment.

## December 24, 2026 Central · T-030 · Codex · [Browser-free delivery checks](PRODUCTION_DELIVERY_CHANNELS.md)

A read-only aggregate check found the existing training-folder scan with zero pending and failed files. Three reference files matched saved timestamps and remained stable across two metadata passes. Independently tested a browser-free discovery and evidence prototype on 48 synthetic cases. Confirmed Gmail send response handling on main 1eadf74. File arrival from the carrier, access isolation of a future importer and a real PC-off correction remain unverified. No changes to live sources or the access study.

## December 24, 2026 Central · T-030 · Codex · [ARC reply matching](PRODUCTION_DELIVERY_CHANNELS.md#arc-reply-matching) · HOLD

Documented a possible browser-free link between submission copies and quoted reply forms. The separate local candidate matcher passed 48 synthetic tests after extraction. One submission may have several responses, and one policy may have multiple attempts. Require independent evidence for resolution. Only design guidance is shared. No private records, schedules, external communications, carrier writes or release.

## December 24, 2026 Central · T-030 · Codex · [ICM and AWS delivery pilot](PRODUCTION_SOURCE_PILOT.md) · HOLD

Identified the AIL ICM Web Reports contact route, multiple writers per Global ID, GlobeIQ’s nightly tracker and the CAS 30-day NTO exception query. Verified only the GlobeIQ AIL login screen. Tested a synthetic dual-month correction and independent policy actions. Review caught a detail-week mismatch and an impossible pre-submission posting. Fixed both in the isolated experiment and passed 42 tests from the archive. No account changes, outreach, carrier connections, jobs, release or study changes.

## December 24, 2026 Central · T-030 · Claude · Gmail integration for Production receipts · HOLD

Built a disabled, read-only receipts reader on `claude/project-thread-fo1bbi` at f29ce40 from main 1eadf74. It finds mail in pages, verifies the sender from Gmail's own result, separates copies, replies, automatic replies, reopen requests and accepted questionnaires, compares all ten fields and lists what still needs proof. Fictional mail only. 62 focused tests, tsc clean. See the handoff in [current work](CURRENT_WORK.md). No live mailbox, permission, schedule, migration, preview, merge or release.

## December 24, 2026 Central · Codex · T-030 · [GlobeIQ and CAS self-service check](PRODUCTION_SOURCE_PILOT.md#self-service-reporting-check) · HOLD

Checked Impact Manage, Agency Reports, the Resource Center catalogs, AIL’s portal guides and connected Gmail for scheduled delivery. Confirmed access to the CAS documentation only and a separate GlobeIQ sign-in screen. A seven-message, fictional compatibility test against f29ce40 confirmed that report examples cannot be imported by the ARC receipts reader. No mailbox changes, actual report ingestion, carrier writes, external requests for setup or deployment.

## December 24, 2026 Central · T-030 · Sprint checkpoint · HOLD

George paused GlobeIQ. Codex reconfirmed the [stale MOD issue](PRODUCTION_DELIVERY.md#independent-replay-check) on draft #75 at 1814277. All six orders failed on the original queue and passed with the separate 3c91c6c settlement logic, including correct next item and unchanged credit. Three additional controls passed. No integration or release. Gmail f29ce40 remains disabled and pending full review. No change to ICM and Impact observation.

## December 24, 2026 Central · T-030 · Codex · Gmail review · HOLD

[Independent Gmail review](PRODUCTION_RECEIPTS_REVIEW.md) on f29ce40. The 62 focused tests and isolated typecheck passed. Further fictional probes exposed authorization, cross-agent proof, conflicting copy, negation, history recovery and subject format problems. Reader stays disconnected pending corrections and independent retest. No release, live integration or carrier action.

## December 24, 2026 Central · T-030 · Codex → George · Private preview ready · Release HOLD

Retested [draft #75 at 7f8dcb0](https://github.com/ghuntailife-commits/trucker/commit/7f8dcb09c93e5a7fe437cbc8a46be7d2b86e24b1) on invented data. All 219 focused tests and 77 independent checks passed (31 Production, 35 MOD, 11 integrated). D1–D7 rechecked. An ambiguous bare ID now updates neither item. Naming the AWS action moves only that item. After an Impact confirmation, Home changed from one due today to zero and one waiting. Today kept the deadline warning. A repeated stale row did not undo clearance. The second MOD, call list and posted amount were unchanged. The COD requires actual draft text. Claude reported 1,336 passing tests, typecheck and build.

Offline HTML and PDF in George’s Dispatch Library use the branch components, a fictional account, limited navigation, sample call list and schedule. Checked linked pages, COD and Impact proof, RT99, questionnaire and keyboard flows in Chromium. Phone 390 px, tablet 768 px, desktop 1440 px and 2149 px for simulated 67%. The screenshots cover day and night. Real letter and report fields, server-side permissions, persistence, carrier connections and proposed timing limits remain unverified. No approval to ship or activate services. Keep the deployment guard on the draft. Main 1eadf74 unchanged.

## December 24, 2026 Central · T-030 · Claude · Gmail receipts corrections · HOLD

Corrected all six items from [the independent review](PRODUCTION_RECEIPTS_REVIEW.md) on `claude/project-thread-fo1bbi` at 240bf22. 99 of 118 new tests failed on f29ce40 first. Now 180 receipts tests and the full 1,297 pass, with typecheck and a local build. Reader stays off and unconnected. Waiting for Codex's retest. See [current work](CURRENT_WORK.md).

## December 29, 2026 ET · Codex · T-030, T-040–T-044 · six independent draft reviews

See [CURRENT_WORK.md](CURRENT_WORK.md#december-29-2026-et--codex--claude--george--independent-review-of-8287) for exact heads, findings and synthetic reproductions. #83 PASS and preferred over #74; #84 PASS (full 185 files / 1,193 tests). #82 HOLD (two COD proof failures; live JSON schema compatible without writing records), #85 HOLD (wording/source and saved override risks), #86 HOLD (DNC/reminder bypass and one-number conflicts), #87 HOLD (two direct-bill presentation regressions). All drafts, all release HOLD until George's approval. No deploy, merge, provider send, or production data write. Documentation only; TASKS updated.


## December 29, 2026 ET · Codex · #83/#84 release

George authorized both PASS releases and closure of #74. Squash merges 15f716d76655190c7a4283ecc345f71d9f6d8b66 and f2d0e241f3d572498638a2fa37e34cfe849a4f81, combined 186 files / 1,194 tests, typecheck and build pass. Vercel success on both; live version dpl_EwJ7QBMpx7e84LW5v1f6Zq3uXEeF; actual deployed CSS synthetic hover checks and actual deployed JS synthetic cash values pass. No customer data or writes. #74 closed unmerged. #82/#85/#86/#87 stay HOLD with Claude. Full evidence, limits, rollback and proposed coordination in CURRENT_WORK.md.

## December 29, 2026 ET · Codex · T-047 review webhook and follow-ups

Enabled narrowly scoped GitHub review events for #82, #85, #86 and #87. A live #87 event yielded a completed automated HOLD on 43103c4. The 165 focused tests and full suite of 1,205 passed, but three extra credit-sign checks failed. #82 (2067d44), #85 (a6733c1) and #86 (65c2865) also stay HOLD. George approved one automatic Claude fix attempt per draft, then stop for review. Claude setup pending. Main f2d0e24 passed 1,194 tests. Reopened T-040 for two Call hover cases, and T-041 for carrier rounding verification. See [details](CURRENT_WORK.md) and [trigger scope](reviews/DISPATCH_TRIGGER.md). Documentation only, no production or PR branch changes.

## December 29, 2026 ET · Codex · six requested revisions

[CURRENT_WORK.md](CURRENT_WORK.md) records #71 b1ca85e, #86 65c2865, #82 2067d44, #85 a6733c1, #87 43103c4 and #88 5c086df. All six HOLD. STOP with a picture reached both mocked carriers on each phone draft. #88 fixed the missing-policy deletion path but failed wrong-insured and duplicate-policy undo tests on both main and the draft. Fictional tests only. No merge or deployment.

## December 29, 2026 ET · Codex · six follow-up reviews

[Review evidence and acceptance tests](CURRENT_WORK.md#codex-review-of-six-revisions-on-december-29-2026). All requested heads matched and remain HOLD. #71 and #86 passed the original STOP and retired-number checks with unresolved receipt failures. #82 and #88 together passed the prior relink and exact duplicate cases but failed four additional checks. #90 lost newer settings in an older editor and allowed a second signing destination. #72 passed layout and reset checks but missed six routing cases. Offline testing only. No repair run, release or production action.

## December 29, 2026 ET · Claude · T-012, T-013, T-017, T-025, T-030, T-043, T-046, T-048 · one correction round

Corrected every finding in Codex's review 2ae3494 with George's approval for one round: #71 f27f701 (S1, S2), #86 0344344 (#71 merged in), #82 53782da (M5), #88 ed59d94 (U3, U4), #90 11f19ee (F2, F3), #72 58ae957 (C1, C2). Full suites 1,271 / 1,340 / 1,313 / 1,220 / 1,217 / 1,365, and 1,339 with #82 and #88 merged locally. Typecheck and build pass on all seven. Tests for every finding fail on the reviewed commits, except where a new test file could not load there and the loss was reproduced separately (F2). [Findings, evidence and open points](CURRENT_WORK.md). No merge, deployment, preview, live data, real message or paid AI call. All six stay HOLD for Codex's re-review and George's release approval.

## December 29, 2026 · Codex · Corrected Dispatch drafts reviewed

[Exact commits, reproductions, Twilio references and decisions](CURRENT_WORK.md#codex-re-review-of-six-corrected-drafts-on-december-29-2026). #71 f27f701 and #86 0344344 HOLD for Twilio START chronology and cross-carrier exposure before successful retry. #82 53782da HOLD alone for two undo paths. M5 passes. #88 ed59d94 PASS. The local pair passed 190/190 focused checks. The explicit retrospective note exception remains available. The private pilot’s one failure with #82 is the retired “carrier” wording. #90 11f19ee HOLD for bare domains in the signing words. #72 58ae957 HOLD for accented names in team questions. Prior reproductions, mocked providers, fictional records and offline component checks only. All six remain drafts. Stopped for George’s decisions on repairs and releases.

### December 29, 2026 · Codex · Additional Twilio retry evidence

[Focused rerun of the six pinned drafts](CURRENT_WORK.md#december-29-2026--codex-rerun-of-the-same-six-revisions). No verdicts changed. On #71 and #86 an identical SID can receive conflicting times across the consent and event records after a partial save. Reproduced both an older START reopening texts and a replayed STOP overriding a newer START. Mocked providers and fictional records only. George retains every repair and release decision.

## December 29, 2026 ET · Claude · T-012, T-017, T-030, T-043, T-046, T-048 · second correction round

George authorized one additional round on the remaining HOLDs. #71 626e993 (consent chronology, one message as one decision, carriers' own records read before each text by George's choice), #86 de0c299 (contains #71), #82 718dba4 (contains #88 for both undo paths), #90 15387b7 (addresses in the signing words), #72 1ab7c99 (accented names). #88 stays at ed59d94. Full suites 1,320 / 1,433 / 1,341 / 1,456 / 1,463, typecheck and build pass. All six merged in a throwaway tree pass 2,087 tests and the typecheck, with conflicts only in vercel.json. The new tests fail on the reviewed commits: 46, 30, 2, 170 and 68. [Evidence, risks and decisions](CURRENT_WORK.md#correction-round-complete--ready-for-independent-codex-review). Fictional records and mocked providers only. No merge, deployment, preview, live data, real message, provider setting or paid API call. All six wait for Codex and George.

## December 29, 2026 · Codex completed the six-draft re-review

Reviewed handoff `6770bb819926e48b1ff20fec6678f89317ba11c3` once. #71 and #86 HOLD. A reminder still reached both mock carriers when a STOP was saved during the carrier lookup, and when both writes failed before the STOP appeared on the carrier list. Both same-ID replay checks passed. #82, unchanged #88, the local pair, #90 and #72 passed the scoped checks. [Exact heads, limitations and decisions](CURRENT_WORK.md#codex-independent-review-of-the-december-29-correction-round). George retains all repair and release decisions.

## December 29, 2026 · POS premium and call guide

Codex reviewed [#87](https://github.com/ghuntailife-commits/trucker/pull/87) `18cb22ef8716c8747830945df912c80ba679098b` first. PASS. All three Special Billing credits fell back to $54.38. [#89](https://github.com/ghuntailife-commits/trucker/pull/89) `72fc0ff540c48fc9f04b22cb8b7af6945d524ff2` includes #87. HOLD on G1–G6. Claude owns the corrections. [POS review](CURRENT_WORK.md#pos-review-on-december-29-2026) includes the fictional reproductions, checks and limits. George decides release separately. No merge or live change.

### December 29, 2026 · T-044 released

George approved [#87](https://github.com/ghuntailife-commits/trucker/pull/87). Codex merged the unchanged POS premium fix at [`8651a5a`](https://github.com/ghuntailife-commits/trucker/commit/8651a5a9851d7079bcdbfb2116e3b40f3df4f0be). [Vercel](https://vercel.com/ghunt/dispatch/J569VKebcw1xg5oFWFrYGkPZSzH7) succeeded and the public site served the matching deployment. [Verification and rollback](CURRENT_WORK.md#pos-premium-release-on-december-29-2026). #89 remains on hold.

### December 29, 2026 · T-045 G1–G6 corrected

Claude pushed `4421244b42a6a1417d6f2bbfb34e3eb6719b2a78` to [#89](https://github.com/ghuntailife-commits/trucker/pull/89) (draft). All six findings have regression tests: 30 of the 34 new tests failed on 72fc0ff, all pass now. Full suite 1,286, TypeScript and production build passed. #87's files are unchanged. [Corrections, evidence and six questions for George](CURRENT_WORK.md#pos-call-guide-corrections-on-december-29-2026--t-045-g1g6--awaiting-codex-re-review). Awaiting Codex re-review. Not merged or released.

## 2026-12-29 · Five drafts live, STOP timing corrected · Claude

George approved #87, #88, #82, #90 and #72 on a card after Codex passed them. All five are on main (8651a5a, df28dd1, 072cc04, bef1537, 270a55b), each deployed successfully before the next. #91 followed at 85c544c on George's approval, without a Codex review. #71 (2aeaf4e) and #86 (b6e7fcb) now check for a STOP again right before sending. They wait for Codex and are not approved for release. See [release and handoff](CURRENT_WORK.md#five-drafts-released-on-december-29-2026).

### December 29, 2026 · T-045 back to Codex

[#89](https://github.com/ghuntailife-commits/trucker/pull/89) at `02af15cd3ed4c23ef7c273644b0caa7b3e97b68f`: main `ff16295` merged in, plus George's answers on term conversions and Do Not Call. 2,354 tests, TypeScript and build passed. Not merged or released.

### December 29, 2026 · T-045 graded clients and optional bot

[#89](https://github.com/ghuntailife-commits/trucker/pull/89) at `8d931e81d3bfaa89195683059ac84b999c35f153`, after Codex's PASS on `02af15c`. Inflation brief for graded clients with the local funeral price, underwriting bot optional. 2,361 tests, TypeScript and build passed. Awaiting Codex on this head. Not merged or released.

## 2026-12-30 · Texting follow-up and library states · Claude

#71 (d44d563), #86 (c5f6bbe) and [#93](https://github.com/ghuntailife-commits/trucker/pull/93) (ff16295) went live on December 29 through George's GitHub account. #93 lets hand-sent texts go when carrier history is incomplete. Reminders and connector sends still need it, and whether they go out is not yet confirmed. [#95](https://github.com/ghuntailife-commits/trucker/pull/95) (61fca31, T-052) limits the contact library to the picked agent's licensed states. George approved it on a card, without a Codex review.

### December 30, 2026 · Automatic reminders · Claude

Reminders were held from #71's release until [#96](https://github.com/ghuntailife-commits/trucker/pull/96) (c21b65f). They now follow #93's rule for hand-sent texts. George approved it on a card, before a Codex review. The cause of the failing live carrier check is still open.

### December 30, 2026 · Carrier check removed · Claude

[#98](https://github.com/ghuntailife-commits/trucker/pull/98) (e2ee8b6) removes the Twilio and Telnyx lookup before each text, at George's request and before a Codex review. Saved STOPs and the team Do Not Call list still block.

### December 30, 2026 · Lost text replies · Claude

Each due reminder could point Twilio's reply address at the deployment's own `vercel.app` name, which refused the replies. [#99](https://github.com/ghuntailife-commits/trucker/pull/99) fixes the address and [#100](https://github.com/ghuntailife-commits/trucker/pull/100) recovers what was lost. Both are drafts waiting for George. Rule for later work: anything a carrier stores or calls later uses `SITE` in `src/twilio/server.ts`, never `publicUrl(req)`.

### December 30, 2026 · Reply fix released · Claude

#99 (33d567f) and #100 (8597a40) are live with George's approval, before a Codex review. The recovery saved 51 lost replies (December 12 to 30), and a second count found none missing.

### January 1, 2027 · Production #103 released · Claude

[#103](https://github.com/ghuntailife-commits/trucker/pull/103) is live at 1c6ab22, the audited 4441ec1, with George's approval. No database change. Saving ICM reports needs the private server setting `PRODUCTION_ICM_PAYEE_ID`; without it the server refuses and the rest works. Once an archive has been saved, do not simply revert: the older reader rejects it. Turn `PRODUCTION_PILOT` off instead, or keep the new reader.
