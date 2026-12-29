# Dispatch · Thread map and open work

December 23, 2026 ET · GitHub main 1eadf74 · 17 open PRs at inventory. Claude task names and unanswered prompts come from George's screenshots. GitHub cannot show unsent or local Claude work. Confirm status in the source chat before retiring it.

George resumed Results and ICM research. Planning only. Release approval remains with George. For Results, POS, ICM or policy research, read the [source directory](SOURCE_DIRECTORY.md), [policy lifecycle](POLICY_LIFECYCLE.md) and [Results plan](RESULTS_MASTER_PLAN.md). Record new locations, dates, evidence, exceptions and unresolved conflicts in the relevant shared topic before handoff. Keep private records out of GitHub.

## December 24 · Parallel planning

Use the [December 24 to January 3 sprint plan](SPRINT_2026-12-24.md) for a separate coordination conversation. Agency integrations stay in the current T-030 conversation, with Claude’s implementation in Improve the Results page. Keep [Production workflow decisions](PRODUCTION_WORKFLOWS.md) with that work. Use the [MOD letters and delivery](PRODUCTION_DELIVERY.md) brief for a separate Production sprint thread. **Production sprint — MOD letters and delivery** is active in the Claude DISPATCH project. It owns the isolated module and tests. Improve the Results page remains the sole writer on draft #75. Codex continues Agency discovery and independent review. The sprint changes no release approvals.

## Start here

Use one existing Claude conversation per area. Use **Dispatch - Project Development** for coordination and the project-wide queue. Read [CURRENT_WORK.md](CURRENT_WORK.md) first, then this map and [WORKFLOW.md](WORKFLOW.md). Check the latest branch head before acting. A pending review is not a release approval.

| Next owner | Existing Claude thread | Job and next action |
|---|---|---|
| Codex | Build AI calibration workspace (the original main thread, where #26 was built) · Results owns the Show Patterns report after merge | [#26](https://github.com/ghuntailife-commits/trucker/pull/26) at 7b945f5 fixes 26-B and 26-D from the review of 060603a. HOLD and disabled. Independent review of 26-A through E is queued. Keep the original [#26](https://github.com/ghuntailife-commits/trucker/pull/26) branch and owner until acknowledged. This is a separate job from the paused dashboard. |
| Codex | Build AI calibration workspace | [#73](https://github.com/ghuntailife-commits/trucker/pull/73) at c8b9dd2 is phase 1, approved by George in D6. Draft, off, based on [#26](https://github.com/ghuntailife-commits/trucker/pull/26). Review access, blind mode, the migration and scoring, plus the statistics of the second readiness check. [#66](https://github.com/ghuntailife-commits/trucker/pull/66) at 0f720d8 is the fictional prototype with the corrected statistics. Never merge #66. |
| Codex | Improve the Needs Number page | [#65](https://github.com/ghuntailife-commits/trucker/pull/65) at 037bd55 already combines the [#49](https://github.com/ghuntailife-commits/trucker/pull/49) layout work and selected [#50](https://github.com/ghuntailife-commits/trucker/pull/50) search changes. Recheck narrow rows and Phone search on the same branch. The Phone thread should link here. No second implementation. |
| George | Improve Contacts and the library | [#4](https://github.com/ghuntailife-commits/trucker/pull/4) DNC registry. Keep the older registry branch parked. Claude owns the corrections on [#71](https://github.com/ghuntailife-commits/trucker/pull/71). Check what already shipped before reviving this older branch. Coordinate with Phone and Admin. |
| Codex | Dispatch - Project Development | [#64](https://github.com/ghuntailife-commits/trucker/pull/64) at 8c50e63, local visual review tool. Investigate CSS module name collisions under identifier minification. Keep separate from app PRs. |
| George / Claude | Build POS policyholder dialing tab | T-044 #87 at 18cb22e passed, awaiting George. T-045 #89 at 72fc0ff is on HOLD. Claude addresses [G1–G6](CURRENT_WORK.md#pos-review-on-december-29-2026) and returns a new head for review. #87 goes first. |
| George | Build POS policyholder dialing tab | [#46](https://github.com/ghuntailife-commits/trucker/pull/46) Chrome Web Store path parked. Confirm whether publication is still wanted. Check the local 0.3.4 patch and held-entry retry status separately. No publication or live retry authorized. |
| Claude + Codex | Improve the Results page | T-030 · Retain Results and add permanent Production alongside it. See [V6](RESULTS_MASTER_PLAN.md) and [integration plan](PRODUCTION_INTEGRATION.md). Coordinate one shared sale-to-policy link. If a separate Improve the Production page thread is created, record ownership before parallel work. POS import stays with its existing thread. Prototype fc6adcb is reference only. Draft #75 at 7f8dcb0 includes MODs, Today and Home. Codex verified the offline preview. Await George’s review before any live change. |
| Claude → Codex | Gmail integration — Production receipts | T-030 · Isolated Gmail receipts reader, off, branch claude/project-thread-fo1bbi 240bf22, no PR. Six [Codex findings](PRODUCTION_RECEIPTS_REVIEW.md) corrected, HOLD until retest. Owns src/production/receipts/ only. See [current work](CURRENT_WORK.md). |
| Shared | Dispatch - Project Development | [#2](https://github.com/ghuntailife-commits/trucker/pull/2) is the ongoing shared documentation branch. Keep the map and handoffs here. |

## Correction round of December 29, ready for Codex

Claude has stopped on all six. Codex reviews next, then George. Evidence is in CURRENT_WORK.md under "Correction round complete — ready for independent Codex review".

| Draft | Exact commit | Home thread |
|---|---|---|
| #71 | 626e993399485a0f8c2135667bc39b2641c25afc | Improve Contacts and the library |
| #86, contains #71 | de0c2998a1819b3e5929edcac8263dcd4c1cce18 | Improve the Phone page |
| #88, unchanged | ed59d9468bf99c1730071c79e60bcbb107bdede1 | Improve the Results page |
| #82, contains #88 | 718dba493f5f570fcae30aa8e51f9474185f072f | Improve the Results page |
| #90 | 15387b7fcc25118ed3a5e14816d8c492a9f02c01 | Improve Admin and Settings |
| #72 | 1ab7c9961a59ee67cb9f484c52acedef57cfdb33 | Polish the Coaching page |

## Questions waiting on George

- **Calibration** · Decided by George in D6 (12-23): design direction, phase 1 for his own calls only, the six behaviors, notes kept 12 months. The second readiness check (30 examples each way, 95% lower bounds of 75% precision and 70% recall) is provisional until Codex reviews its statistics, and [#73](https://github.com/ghuntailife-commits/trucker/pull/73) does not use it. The 20% unknown ceiling is unchanged. Still needs separate approval: migration, bringing in saved answers, any paid run, turning it on. See [proposal](AI_CALIBRATION_PROPOSAL.md).
- **DNC** · George decided in D7 to hold texts when the registry is unavailable, recheck before sending and prevent duplicates. See T-017.

## Move the outstanding task, preserve the original discussion

| Source thread | Destination | What must survive |
|---|---|---|
| Build AIL policy dictionary | Build POS policyholder dialing tab | Keep dictionary decisions and [#41](https://github.com/ghuntailife-commits/trucker/pull/41), [#48](https://github.com/ghuntailife-commits/trucker/pull/48) and [#52](https://github.com/ghuntailife-commits/trucker/pull/52) history. [#52](https://github.com/ghuntailife-commits/trucker/pull/52) was included in [#53](https://github.com/ghuntailife-commits/trucker/pull/53). Check outstanding code questions. |
| Same dictionary thread | Improve the Today page | **Done.** Claude verified in "Restore Austin's Today tab" 2026-12-23: 1,055 removed, no calls, notes or results touched. Nothing to transfer. |
| Add READING ICM folder to Spotter | Build up Spotter’s training knowledge | [#36](https://github.com/ghuntailife-commits/trucker/pull/36) and [#37](https://github.com/ghuntailife-commits/trucker/pull/37) merged. Check whether the 12-PDF organization task remains open. Preserve the AIL plan codes exception. No file moves. |
| Pull training video transcripts from Spotter | Build up Spotter’s training knowledge | Check for remaining videos, keep the completed transcript index and source links. |
| Add DNC registry to Dispatch | Improve Contacts and the library | Keep [#4](https://github.com/ghuntailife-commits/trucker/pull/4) and the D7 decision together. Phone owns only the related UI. |
| Fix missing morning reminder text | Improve the Calendar page | Verify the unsent reminder separately from a rule-based skip. Phone can help check delivery. Do not resend messages. |
| Dispatch - Project Development | Improve the Needs Number page | Transfer [#65](https://github.com/ghuntailife-commits/trucker/pull/65) review context once. Improve the Phone page tracks the search checks by link. Keep project coordination in Dispatch - Project Development. |
| Extract POS knowledge for new project | Separate POS Knowledge Base project | Preserve the handoff document and remaining questions. Keep POS training separate from Dispatch implementation and other sales processes. |

## Other existing homes

- **Task register:** [TASKS.md](TASKS.md). **Audit 2026-12-23:** [PROJECT_AUDIT_2026-12-23.md](PROJECT_AUDIT_2026-12-23.md).
- **Improve the Spotter page** is Spotter's software home (#68 lives there). Build up Spotter’s training knowledge stays content-only.
- **Scheduled tasks** "Coaching knowledge base research" and "Grow Morning Wisdom library" wake the original main thread (now titled Build AI calibration workspace). Since D1 (12-23) both open a dedicated branch and draft PR and wait for Codex review and George's approval; neither pushes to main. "Hardcard confirm replies" was deleted (D12). The account-level "TEXTS" task keeps sending George's Quo reminders (D2).

- **Polish the Coaching page** owns Coaching. [#63](https://github.com/ghuntailife-commits/trucker/pull/63) and [#67](https://github.com/ghuntailife-commits/trucker/pull/67) merged. Check for remaining work in the active conversation before starting another edit.
- **Build up Spotter’s training knowledge** owns reference material. [#68](https://github.com/ghuntailife-commits/trucker/pull/68) merged for client transcript answers. Keep private client questions separate from training content.
- **Improve Admin and Settings** owns permissions, settings and integrations. **Improve the Home page** owns Home. No standalone open PR identified for either.
- **Improve the Phone page** owns calls, messages and search. **Improve the Calendar page** owns appointments and reminder scheduling. **Improve the Today page** owns queue and dialing work.

## PRs to keep out of the active build queue

- [#40](https://github.com/ghuntailife-commits/trucker/pull/40) was included in [#44](https://github.com/ghuntailife-commits/trucker/pull/44). [#34](https://github.com/ghuntailife-commits/trucker/pull/34) and [#42](https://github.com/ghuntailife-commits/trucker/pull/42) were included in [#45](https://github.com/ghuntailife-commits/trucker/pull/45). Verify any subsequent differences before retiring old branches.
- [#49](https://github.com/ghuntailife-commits/trucker/pull/49) and [#50](https://github.com/ghuntailife-commits/trucker/pull/50) overlap [#65](https://github.com/ghuntailife-commits/trucker/pull/65). Keep open until George decides after review.
- [#17](https://github.com/ghuntailife-commits/trucker/pull/17), [#24](https://github.com/ghuntailife-commits/trucker/pull/24), [#27](https://github.com/ghuntailife-commits/trucker/pull/27), [#30](https://github.com/ghuntailife-commits/trucker/pull/30) and [#31](https://github.com/ghuntailife-commits/trucker/pull/31) are sample viewers. Never merge them.
- Merged means present in GitHub history. Verify deployment independently.

## Handoff rule

Before archiving anything, get the source conversation's latest decisions, outstanding questions, uncommitted work, branch and PR, checks, blockers and exact next action. Confirm the destination has accepted them. Keep one active writer per job. Update this page when ownership or status changes and append evidence to [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md). Never place private records or transcripts here.

## December 29, 2026 · Follow-up review handoff

See [the six verdicts](CURRENT_WORK.md#codex-review-of-six-revisions-on-december-29-2026) for the requested revisions and reproduction steps. No automatic repair authorized by this review. Keep the following issues in the existing threads if George requests repairs.

- Improve Contacts and the library owns S1 and S2 on #71. Improve the Phone page verifies them on #86 while preserving the chosen carrier split.
- Improve the Results page owns M5 on #82, U3 on #88 and the combined U4 check.
- Improve Admin and Settings owns F2 and F3 on #90. Keep #85 closed.
- Polish the Coaching page owns C1 and C2 on #72. Calls access stays as George decided.

## December 29, 2026 · Codex re-review complete

[Results and exact commits](CURRENT_WORK.md#codex-re-review-of-six-corrected-drafts-on-december-29-2026) supersede the review queue above. **George owns the next decision.** No repair is assigned or authorized. The existing threads remain the reference for each finding.

- Contacts and Phone · #71 and #86 HOLD. Delayed Twilio START and the interval before STOP retry remain open. D1 and D4 pass.
- Results · #82 HOLD standalone. #88 PASS. M5, U3 and U4 pass together locally. The earlier after-the-fact note exception remains.
- Admin and Settings · #90 HOLD. F2 passed. F3 still shows some bare domains in the signing words. Keep #85 closed.
- Coaching · #72 HOLD. C1 passed. C2 still misses accented team names. Preserve Calls access.

Every release requires George’s approval.
