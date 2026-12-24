# Dispatch · Task register

Updated 2026-12-23 22:45 ET by Claude (Dispatch - Project Development). Main **1eadf74** (#67), Vercel success. Every unresolved task has one row. Details live in the PR and in [CURRENT_WORK.md](CURRENT_WORK.md). Thread homes are in [THREADS.md](THREADS.md). Full audit: [PROJECT_AUDIT_2026-12-23.md](PROJECT_AUDIT_2026-12-23.md).

**How to use.** Read this file before starting. Update your rows' Status, Last verified and Next action in the same session you change something. Add a row before new work starts. Never delete a row: set it to Verified complete or Superseded, and remove finished rows only in a monthly cleanup.

**Statuses:** Backlog · Planning · In development · Awaiting George · Awaiting Claude · Awaiting Codex · Under review · Changes requested · Blocked · Ready for approval · Approved for release · Merged · Deployed · Verified complete · Paused · Superseded.
**Priority:** P0 = production, security or data integrity · P1 = important near term · P2 = planned improvement · P3 = future.
**Release states are separate:** implemented, tested, reviewed, approved, merged, deployed, verified in production. Merged ≠ verified.

## Open tasks

| ID | Title | Area | Owning thread | Responsible | Pri | Status | PR / branch | Depends on | Last verified (date) | Next action | Decision needed |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T-001 | Scheduled tasks still push straight to main | Infra | Dispatch - Project Development | George → Claude | P1 | Awaiting George | tasks "Coaching knowledge base research", "Grow Morning Wisdom library" | — | Prompts read 12-23: both say commit and push to main, conflicting with WORKFLOW.md (Coaching run on 12-23 did ask first, #67) | George picks; Claude edits the two prompts to "branch + draft PR + ask George" | Change both prompts to branch + PR + approval (rec), or pause them |
| T-002 | Stale one-day scheduled task "Hardcard confirm replies" | Infra | Dispatch - Project Development | George | P3 | Awaiting George | — | — | Enabled; only acts on 2026-11-13, next fire 2027-11-13 | Pause or delete it | Delete it (rec) |
| T-003 | Appointment reminders: two systems, one decision | Calendar | Improve the Calendar page | George | P1 | Awaiting George | — | — | 12-21: Quo hourly task "TEXTS" sends George's reminders; Dispatch auto reminders off for George (Bradley only). Skylar miss unexplained (AI task slip); Carl skipped by rule | Answer the 12-21 card; if Dispatch, pause "TEXTS" at the same moment | Keep Quo task, or switch George (then team) to Dispatch's fixed-rule reminders and pause "TEXTS" (rec) |
| T-004 | #26 Show Patterns AI · Codex recheck of 26-A–E | Results / AI | Build AI calibration workspace | Codex | P2 | Awaiting Codex | #26 review/show-insights 060603a | — | 12-24: 1,649 tests, build pass, disabled in prod | Codex reviews 4f2928f..060603a, PASS/HOLD by ID | None until Codex reports |
| T-005 | AI Calibration workspace phase 1 | AI | Build AI calibration workspace | George, then Codex | P2 | Awaiting George | #66 claude/ai-calibration d79bed1 (never merge) | T-004 | 12-24: proposal + fictional prototype only | George answers 4 questions; Codex reviews design | Build phase 1?; six behaviors; second readiness check; retention 12 months |
| T-006 | Label the 41 analyzed calls blind | AI | Build AI calibration workspace | George | P2 | Blocked | — | T-005 | 41 saved answers only on George's PC (.dispatch-review-3live) | Wait for workspace or label by hand | Who labels (George or delegate) |
| T-007 | Rule for contacts who left the list (skews show/no-show) | AI | Build AI calibration workspace | George | P2 | Awaiting George | #26 | T-004 | 8 of 9 skipped calls were no-shows | Claude proposes rule after Codex recheck | Keep skipped calls as unknown vs historical ownership |
| T-008 | #65 Needs Number phone fix + Phone +1 search | Needs Number / Phone | Improve the Needs Number page | Codex | P2 | Awaiting Codex | #65 claude/project-thread-4wrf39 cca971c | — | 12-24: 1,115 tests, build, Vercel pass, mergeable on 1eadf74 | Codex rechecks 49-A and phone search | Release after PASS |
| T-009 | Close #49, #50 after #65 resolves | GitHub | Dispatch - Project Development | George | P3 | Awaiting George | #49, #50 | T-008 | #65 carries both | Close when #65 merges | OK to close |
| T-010 | Close #40, #42 (shipped) and #34 (superseded) | GitHub | Dispatch - Project Development | George | P3 | Awaiting George | #40 in #44; #42 in #45; #34 → #48/#53 extension | — | #42 0 commits ahead of main; #40 shipped in f2d1528 | Close without merge | OK to close |
| T-011 | #64 offline visual review tool | Infra | Dispatch - Project Development | Codex | P2 | Changes requested | #64 review/visual-checks 8c50e63 | — | Claude 12-24: minifyIdentifiers causes CSS-module name collisions (false layout errors) | Codex drops minifyIdentifiers, reruns | Merge as tooling? (later) |
| T-012 | Coaching polish (7 fixes) | Coaching | Polish the Coaching page | George → Claude | P1 | Awaiting George | — | — | 12-24 audit: all tabs work, phone fits; 7 rough spots | George replies with numbers | Build 1–7 as one release (rec) |
| T-013 | Coaching Calls tab and weekly note read Quo calls only | Coaching | Polish the Coaching page | George | P2 | Awaiting George | — | — | 12-24 audit | — | Hide for Dispatch dialers, or make them read Dispatch calls (bigger) |
| T-014 | Verify "Assign practice" saves on live (#63 schema) | Coaching | Polish the Coaching page | George | P1 | Awaiting George | #63 (merged, deployed) | — | Not verified in production | George: Coaching > Team > Assign practice, report if it saves | — |
| T-015 | #68 Ask Spotter about a client: verify on real transcripts | Spotter | Improve the Spotter page | George | P1 | Deployed | #68 merged 3351ea4 | — | Deployed 12-24; only demo data tested | George asks one real client question | Victor: whole team's clients or own only |
| T-016 | DNC registry #4 rework | Contacts | Improve Contacts and the library | Codex | P2 | Changes requested | #4 review/contacts-suppression fd1d8fe (stale, behind main) | T-017 | 12-22: Codex fixes 1–4 not pushed; #38 opt-out list already live | Codex rebases on main, fixes Clear, batch skips, toast | Texts when registry unreachable (T-017) |
| T-017 | DNC: texts when the check can't be reached | Contacts | Improve Contacts and the library | George | P2 | Awaiting George | #4 | — | Asked 12-21 and 12-22 | — | Hold texts until confirmed (rec) vs send like calls |
| T-018 | DNC migration (dispatch_suppression) | Contacts | Improve Contacts and the library | George | P2 | Blocked | #4 | T-016 | Never applied; prior migration declined | After review: George approves outside calling hours | Approve migration (later) |
| T-019 | POS term and remaining whole-life codes | POS | Build POS policyholder dialing tab | George | P1 | Awaiting George | — (Admin code decisions live via #58) | — | 12-23 table: 284 of 290 term codes, ~45 M/Y WL codes excluded from totals | George decides in Admin > code decisions | Which codes count |
| T-020 | POS: Select Life, B2000, @/& plan codes | POS | Build POS policyholder dialing tab | George / Claude | P2 | Awaiting George | — | — | Select Life pending; B2000 = ADB rider unconfirmed; LPU@65, X10YR&C held as mismatch | George confirms B2000 and Select Life; Claude adds @/& parsing when held entries show it | B2000, Select Life |
| T-021 | Impact import reconciliation (392 numbers) | POS | Build POS policyholder dialing tab | George | P1 | Awaiting George | extension 0.3.4 | — | Keep 0.3.2 open until reconciled to 0.3.3/0.3.4 rescan | George reports held reasons (no names) | — |
| T-022 | Chrome Web Store distribution | POS | Build POS policyholder dialing tab | George | P3 | Paused | #46 review/impact-store-install | — | Store paused 12-22 | — | Still wanted? |
| T-023 | Chrome's real Allow prompt for the extension | POS | Build POS policyholder dialing tab | George | P2 | Awaiting George | — | — | Never tested (headless can't) | George does one install in normal Chrome | — |
| T-024 | Remove 2020 READING ICM PDFs | Spotter | Build up Spotter's training knowledge | George | P3 | Awaiting George | — | — | George chose remove 12-22; Drive move is his step (Claude can't move his files) | George moves 12 PDFs; thread runs Check now | — (pineapple pause covers ICM analysis, not this file move: George to confirm) |
| T-025 | Assumptive language Coaching card | Coaching | Build up Spotter's training knowledge | George | P3 | Awaiting George | — | — | Offered 12-24, unanswered | — | Make the card? |
| T-026 | POS Knowledge Base questions (F3, 13 items) | POS KB (separate project) | Extract POS knowledge for new project | George | P3 | Awaiting George | — | — | Doc M6opHpUJBRdrcww5ejrLv3 | George answers in that doc | 13 questions |
| T-027 | Hide George from Victor (built, held) | Admin | Improve Admin and Settings | George | P3 | Paused | old wip 20a2384, 2719ba8 | — | Held since 12-16 | Rebuild on main if wanted | Still wanted? |
| T-028 | Google OAuth verification (logo, Drive scope) | Admin | Improve Admin and Settings | George | P3 | Backlog | — | — | App in production, unverified, 100-user cap | George submits when ready | — |
| T-029 | Voyage meaning search key | Spotter | Improve the Spotter page | George | P3 | Awaiting George | — | — | Off until VOYAGE_API_KEY is set | — | Turn on? (paid) |
| T-030 | Results/Production dashboard, ICM, cloud browser | Results | Improve the Results page | George | P2 | Paused | review/production-dashboard fc6adcb (no PR) | "pineapple" | Paused 12-23 | Nothing until George says pineapple | — |
| T-031 | Old branches with no PR: review/dispatch-bookings-and-insights (1 commit), wip/auto-results (ringback, auto-hangup), home-exec, wisdom-1210, fix/auto-reload, wip/twilio-dialer, claude/project-thread-rmdh9t | GitHub | Dispatch - Project Development | Claude + Codex | P3 | Backlog | listed | — | 12-23 audit | Each owner confirms superseded; keep until then | Delete later (George) |
| T-032 | Sample viewers: never merge | GitHub | Dispatch - Project Development | George | P3 | Paused | #17, #24, #27, #30, #31 | — | Still open | Close when no longer needed | Close all five? |
| T-033 | Today page carryovers | Today | Improve the Today page | Claude | P3 | Backlog | — | — | 12-20 notes: toolbar clips Re-sort/Fresh, openings panel overflow, footer says keys 1–6 | Verify on main before fixing | — |
| T-034 | Telnyx/Twilio forwarded-call missed logging untested on a real call | Phone | Improve the Phone page | George | P3 | Deployed | ca9676f | — | Never tested live | One real forwarded call | — |

## Recently verified or closed (keep 30 days)

| ID | Title | Result | Date |
|---|---|---|---|
| C-001 | Austin's Today restoration | Verified complete: 1,055 removed, no calls, notes or results touched | 2026-12-23 |
| C-002 | Coaching cards #67 (51 cards) | Deployed 1eadf74 | 2026-12-24 |
| C-003 | Missing morning reminder (Skylar, Carl) | Explained; delivery choice moved to T-003 | 2026-12-21 |
| C-004 | READING ICM folder in Spotter (#36, #37) | Deployed, 13 of 13 read | 2026-12-22 |
| C-005 | Phil and Mario 3 transcripts | Done, in Drive and Spotter | 2026-12-23 |
