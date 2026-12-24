# Dispatch · Master project audit · 2026-12-23

By Claude in **Dispatch - Project Development**, 10:45 PM ET. Builds on Codex's [THREADS.md](THREADS.md). The task list is in [TASKS.md](TASKS.md). This audit only reorganized things: no code, merges, deploys, closed PRs, deleted branches, archived threads, paid AI or production changes. Results, ICM and cloud browser work stay paused until "pineapple".

## 1 · Executive summary

- **Production:** main **1eadf74** (#67 coaching cards) is deployed (Vercel success). #68 (Ask Spotter about a client) is deployed but has only been tested on demo data. #63's Assign practice has not been checked on the live site.
- **Open PRs: 17** (Codex counted 17 too, but the list changed). New: #64, #65, #66. Gone: #67 and #68 merged. #2 is the docs branch. 5 are sample viewers that must never merge. 3 are already shipped or superseded (#34, #40, #42). #49 and #50 are covered by #65.
- **Active engineering:** #26 (awaiting Codex), #65 (awaiting Codex), #66 (awaiting George + Codex), #64 (changes requested, Codex), #4 (stale, Codex).
- **Biggest risks:**
  1. Two scheduled tasks still say "push to main", against the workflow (T-001).
  2. Reminders run on two systems: an AI-run Quo task that missed one client, and Dispatch's fixed-rule reminders, which are off for George (T-003).
  3. #68 and #63 are not verified in production.
- **Codex's THREADS.md is accurate, with 4 corrections** (section 15).

## 2 · Active development inventory

| PR | Branch @ head | What | State | Next |
|---|---|---|---|---|
| #26 | review/show-insights @060603a | Show Patterns AI review | Implemented, tested, Claude-fixed; HOLD; disabled in prod | Codex recheck 26-A–E |
| #66 | claude/ai-calibration @d79bed1 (base #26) | AI Calibration prototype | Fictional only, never merge | George's 4 answers + Codex design review |
| #65 | claude/project-thread-4wrf39 @cca971c | Needs Number phone layout + Phone +1 search (carries #49) | Tested, Vercel pass, mergeable on 1eadf74 | Codex recheck |
| #64 | review/visual-checks @8c50e63 | Offline screenshot/review tool | Changes requested (minifyIdentifiers collisions) | Codex |
| #4 | review/contacts-suppression @fd1d8fe | DNC registry + migration | Stale since 12-21, 4 review fixes not pushed | Codex rebase + fixes; George text rule |
| #46 | review/impact-store-install @659e95b | Chrome Web Store install | Paused | George: still wanted? |
| #49, #50 | Codex drafts | Needs Number UX; Phone search | Covered by #65 | Close after #65 |
| #34, #40, #42 | — | Impact import 0.3.0; Today workspace; AIL reference | Shipped in #45/#44 or superseded by #48/#53 | Close |
| #17, #24, #27, #30, #31 | demo branches | Sample viewers | Never merge | Close when unneeded |
| #2 | docs/dispatch-shared-context | Shared docs | Ongoing | Keep open |
| (no PR) | review/production-dashboard @fc6adcb | Production dashboard prototype | Paused ("pineapple") | — |
| (no PR) | spotter-knowledge | Training knowledge (by design never in releases) | Active | Spotter knowledge thread |

**Merged since 12-22 (all deployed per Vercel):** #67, #68, #63, #62, #61, #60, #59, #58, #57, #56, #55, #54, #53 (with #48, #51), #45 (with #35, #38, #41), #47, #44, #23, #37, #36, #33, #32, #29, #22/#16, #14, #18–#21, #25, #28. **Closed unmerged:** #52 (inside #53), #43 and #39 (inside #44), #1 (replaced by #3/#4/#5).
**Verified in production by a person:** licensed-states editor, Austin's restore, POS pilot (2 households), READING ICM in Spotter, Erik/Tony note fix. Everything else is deployed but not verified.

## 3 · Permanent conversation structure

George's 13 threads are right, with these changes:
1. **Keep "Improve the Spotter page"** (it exists, resolved) as Spotter's permanent software thread. "Build up Spotter's training knowledge" stays content-only, which is George's own rule. Without the software thread, Spotter code has no home.
2. **"Build AI calibration workspace" is the original main thread** (since 11-26). It holds #26, all of December's history and both every-3-days scheduled tasks. Keep #26 there until it merges. Results owns the Show Patterns report after that.
3. **Move the two scheduled tasks** to their page threads when convenient: Coaching research → Polish the Coaching page, Morning Wisdom → Improve the Home page. A scheduled task keeps the thread it was made in, so this needs George's OK to recreate them.
4. **Fold "Build AIL policy dictionary" into the POS thread.** It is the same product area and the same files.
5. **No new threads needed.**

## 4 · Safe to archive (GREEN)

Resolve-only (Claude threads can be hidden, not deleted). Nothing archived by Claude.

| Thread | Why safe | Destination |
|---|---|---|
| Add artifact to project knowledge | 11-05 one-off, done | — |
| Find catch-up contacts missing from Dispatch | 12-12 done, memory has counts; one leftover Drive sheet George may trash | — |
| Let agents edit their own emails | Live 12-21 | Admin and Settings |
| Fix call notes landing on wrong contact | Live, cleanup confirmed | — |
| Edit agents' licensed states in Admin | Live, merged | Admin and Settings |
| Prepare Today tab for redesign | #44 live; harness saved in project files | Today |
| Restore Austin's Today tab | Verified done 12-23 | Today |
| Load AIL resource center into Spotter | Done 12-16; optional "force in 4 skipped files" offer, low value | Spotter knowledge |
| Pull training video transcripts from Spotter | Done; transcripts in Drive and Spotter | Spotter knowledge |

## 5 · Transfer before archiving (YELLOW)

| Thread | Outstanding | Destination | Transfer step | George? |
|---|---|---|---|---|
| Build AIL policy dictionary | Code approvals (T-019), Select Life, B2000, @/& codes (T-020), reconciliation (T-021), Allow prompt (T-023) | Build POS policyholder dialing tab | Done in TASKS.md; POS thread confirms it owns them | Answer code decisions |
| Add DNC registry to Dispatch | #4 fixes, text rule, migration (T-016–T-018) | Improve Contacts and the library | Done in TASKS.md | Answer T-017 |
| Fix missing morning reminder text | Reminder system choice (T-003), open 12-21 card | Improve the Calendar page | Done in TASKS.md; Calendar thread re-asks once | Answer T-003 |
| Add READING ICM folder to Spotter | George's Drive move of 12 PDFs (T-024) | Build up Spotter's training knowledge | Done in TASKS.md | Move the files |
| Extract POS knowledge for new project | 13 F3 questions | Separate POS Knowledge Base project | Doc link in memory + TASKS T-026 | Answer in doc |

**Update 2026-12-23 23:00 ET:** all five transfers are done in TASKS.md and project memory. Every new thread reads both before starting. Fix missing morning reminder text is resolved (D2 decided). The other four can be resolved; resolving keeps their history.

**George's decisions, 2026-12-23 21:46 CT:** D1 yes (done). D2 confirmed. D3 yes, all seven Coaching items, screenshots, Codex review (Coaching thread). D4 yes, one controlled check on George's account (Coaching thread). D5 hold bulk approvals, make a review table by family (POS thread). D6 approve direction, phase 1 George-only, six behaviors, 12-month notes; second readiness check provisional pending Codex's statistics review; no migration, import, paid run or enablement yet (AI calibration thread). D7 yes, hold texts when DNC can't be verified, recheck before send, no duplicates (Contacts thread). D8 (changed 12-24): the Calls tab already includes Twilio and Telnyx transcripts; George chose to show it to everyone, done in #72. Follow-up: Dispatch calls may lack a Listen link (Quo recordings only). D9 Victor: own clients plus agents he leads, server-side, tested (Spotter thread). D10 keep B2000/Select Life flagged. D11 done (branches kept; #49/#50 wait for #65). D12 done. D13 parked. D14 dropped. D15 yes (Coaching thread). D16 hold; proposal first (Spotter thread).

## 6 · Keep active (RED)

Dispatch - Project Development · Build AI calibration workspace (#26, #66, scheduled tasks) · Polish the Coaching page (open polish questions) · Build POS policyholder dialing tab · Build up Spotter's training knowledge · Improve the Needs Number page (#65) · and the empty page threads (Home, Today, Contacts and library, Calendar, Phone, Results, Admin and Settings, Spotter page), which are permanent homes.

## 7 · Could not verify (GRAY)

- **Codex's own conversations.** I can't see them. Paste the prompt in section 16 into Codex.
- **George's other Claude projects**, including POS Knowledge Base.
- **Old long threads, read in part.** I read the latest messages of all 28 threads in full. The original main thread runs from 11-26 and has thousands of messages, so I read it through project memory and the shared docs, not end to end. Decisions older than 12-21 come from memory.
- **The live site.** This cloud session can't reach dispatchdialer.com, so deploys were checked through GitHub status only.
- **review/dispatch-bookings-and-insights.** 1 commit from 12-21 with no PR. It's likely folded into #16, but Codex should confirm.
- **Whether George already moved the 2020 READING ICM PDFs.**

## 8 · Decisions awaiting George (by priority)

| # | Decision | Why it matters | Recommendation | Alternatives and consequences | Blocks | Thread |
|---|---|---|---|---|---|---|
| D1 (P1) | Fix the two scheduled tasks that push to main | They can put code live without your tap | Change both to "branch + draft PR + ask George" | Pause them: library stops growing. Leave as is: risk of unreviewed releases | T-001 | Project Development |
| ~~D2~~ DECIDED 12-23: keep Dispatch reminders off, Quo task keeps sending | Which system sends appointment reminders | Two systems; the AI one missed Skylar | Dispatch's fixed-rule reminders for you, pause the Quo "TEXTS" task at the same moment, add the team after a day | Keep Quo task: occasional misses, replies land in Quo. Both on: clients get double texts | T-003 | Calendar |
| D3 (P1) | Coaching polish 1–7 | Page still rough | Build 1–7 as one release | Pick some; or none | T-012 | Coaching |
| D4 (P1) | Check Assign practice saves live | #63 needs a database table that may not exist | 30-second check by you | — | T-014 | Coaching |
| D5 (P1) | POS code approvals | 284 term + ~45 whole life codes are left out of totals | Decide in Admin > code decisions; term: count only proven codes | Leave out: totals stay low | T-019 | POS |
| D6 (P2) | AI Calibration: 4 questions | Nothing gets built until you answer | Yes to phase 1 for your calls only, the six behaviors, the second check and 12-month notes | Smaller scope, or wait for #26 | T-005 | AI calibration |
| D7 (P2) | DNC: texts when the check is down | Calls go through by design; texts are undecided | Hold texts until confirmed | Send anyway: a texted STOP could be missed during an outage | T-016, T-017 | Contacts |
| D8 (P2) | Coaching Calls tab | DECIDED 12-24: show to everyone (it already reads Twilio/Telnyx transcripts), #72 | — | — | T-013 | Coaching |
| D9 (P2) | Victor and Spotter client questions | Whole team or own only | Own only plus his team tree, if he leads anyone | Whole team: matches what he sees elsewhere | T-015 | Spotter page |
| D10 (P2) | B2000 = ADB rider? Select Life? | Coverage totals | Confirm B2000; keep Select Life pending until a form is seen | — | T-020 | POS |
| D11 (P3) | Close #34, #40, #42 now; #49, #50 after #65; sample viewers #17, #24, #27, #30, #31 | Fewer stale PRs | Close all | Keep | T-009, T-010, T-032 | Project Development |
| D12 (P3) | Delete "Hardcard confirm replies" scheduled task | Stale since 11-13 | Delete | Keep (fires harmlessly 2027) | T-002 | Project Development |
| D13 (P3) | Chrome Web Store (#46) | — | Park until the extension is stable | Publish unlisted | T-022 | POS |
| D14 (P3) | Hide George from Victor (held since 12-16) | — | Drop unless still wanted | Rebuild on main | T-027 | Admin |
| D15 (P3) | Assumptive language Coaching card | Your stated priority | Yes | — | T-025 | Spotter knowledge |
| D16 (P3) | Turn on Voyage meaning search (paid key) | Better Spotter matches | Yes, it's cheap | Leave off | T-029 | Spotter page |

Already decided, not re-asked: PR #26 stays disabled until a George-only pilot; Show Patterns AI only for Austin and Gracie later; Twilio ringback fill-in never goes live; "Show right away" for Spotter trainings; DNC check label rules; 14-dial worn out; pineapple pause.

## 9 · Tasks awaiting Claude

- After D1, edit both scheduled-task prompts.
- After D3, build the Coaching polish on a branch.
- Address Codex's #26, #65 and #66 findings by ID when they arrive.
- Check the Today carryovers on main (T-033).
- Inventory the old branches that have no PR (T-031).
- Keep TASKS.md current.

## 10 · Tasks awaiting Codex

- Recheck #26 at 060603a (26-A to 26-E).
- Recheck #65 (49-A, Phone search).
- Design review of #66.
- Fix #64 (minifyIdentifiers).
- Rebase #4 and apply the 4 review fixes.
- Confirm review/dispatch-bookings-and-insights is superseded.
- Send a short status of anything local or unpushed (prompt in section 16).

## 11 · Production issues needing attention

1. Reminder reliability (D2).
2. Scheduled tasks that can push to main (D1).
3. #68 untested on real data (T-015).
4. #63 Assign practice unverified (T-014).
5. Old untested live paths: forwarded-call missed logging (T-034) and Spotter photos.
No P0 found.

## 12 · Duplicate or superseded work

- #49 and #50 → #65.
- #40 → #44.
- #42 → #45.
- #34 → #48 and #53. Its extension 0.3.0 is superseded by 0.3.4.
- #52 → #53.
- #39 and #43 → #44.
- #1 → #3, #4 and #5.
- The squash-merged branches still show 1 commit ahead. That is the squash, not unmerged work.
- Stale WIP from before December:
  - wip/auto-results holds the ringback fill-in (not for release) and auto-hangup 86d3bd1 (never answered).
  - wip/twilio-dialer, fix/auto-reload, wisdom-1210, home-exec and claude/project-thread-rmdh9t were all released another way.

## 13 · Recommended GitHub cleanup (after George's OK, nothing done)

1. Close #34, #40, #42 and the 5 sample viewers.
2. Close #49 and #50 when #65 merges.
3. Delete the branches that are fully merged (0 ahead, 36 of them), plus squash-merged branches whose PR is merged.
4. Keep these until their owners confirm: wip/auto-results, review/show-patterns-50 (private validation harness), review/production-dashboard, spotter-knowledge, review/dispatch-bookings-and-insights.
5. Keep #2 open as the docs branch.

## 14 · Recommended order of operations

1. George answers D1–D5 (10 minutes).
2. Codex runs the section 16 prompt: status, then #65, #26, #66, #64.
3. Claude applies D1, then builds the Coaching polish.
4. Release #65 after Codex PASS.
5. AI Calibration phase 1 after #26 PASS and D6.
6. DNC (#4) after D7.
7. Cleanup (section 13).
8. Pineapple items only when George says so.

## 15 · Shared documentation

- [TASKS.md](TASKS.md) (new) is the task register.
- [THREADS.md](THREADS.md) is updated with these corrections:
  - Austin's Today restore is done.
  - #26 lives in "Build AI calibration workspace" (the original main thread), not Results.
  - "Improve the Spotter page" is the Spotter software home.
  - Both scheduled tasks are bound to the old main thread.
- [CURRENT_WORK.md](CURRENT_WORK.md) has a short entry. [WORKFLOW.md](WORKFLOW.md) has the session checklist added.

## 16 · Prompt for Codex (paste as is)

> Read TASKS.md, THREADS.md and the newest CURRENT_WORK.md entry on docs/dispatch-shared-context in ghuntailife-commits/trucker. Then reply with: (1) any local, unpushed or unshared work, with files and purpose; (2) status of your rows in TASKS.md (T-004, T-008, T-011, T-016, T-031), correcting anything wrong; (3) whether review/dispatch-bookings-and-insights is superseded; (4) any decision George gave you that is not in TASKS.md or BUSINESS_RULES.md. Update your TASKS.md rows on the docs branch (fetch first, keep others' edits). Then do your queue in this order: #65 recheck, #26 recheck at 060603a, #66 design review, #64 fix. No merge, deploy, settings change or paid AI run.

## 17 · What Claude can and cannot do across conversations

| Capability | Supported? | How |
|---|---|---|
| Merge conversations | No | — |
| Move history between threads | No | Quote or summarize it, or link to the thread |
| Connect related conversations | Partly | Threads link to each other. A thread can message another when the work depends on it. The coordinator relays messages |
| Transfer project context | Yes, by writing it down | Project memory, the shared docs, TASKS.md |
| Shared persistent instructions | Yes | Project instructions (Project settings), CLAUDE.md and AGENTS.md in the repo |
| Shared project memory | Yes, inside this project | Every Claude thread here reads and writes it. Codex and other projects can't |
| Read other conversations | Yes, inside this project | Any thread in this project. Not Codex chats, not other projects |
| Central task registry | No built-in one | TASKS.md fills that role |
| Archive without losing work | Yes | Resolving hides a thread but keeps its history, and it can be reopened. Nothing is deleted |
| Automatically update shared docs | No | Each session writes its own updates. A scheduled task could, but it isn't recommended |

## 18 · What George should do next

1. Rename this thread "Dispatch - Project Development" from its menu (Claude can't rename it).
2. Answer D1 (scheduled tasks) and D2 (reminders) here.
3. Reply to the Coaching thread with the numbers you want (D3) and check Assign practice (D4).
4. Open Admin > code decisions for POS codes (D5), or tell the POS thread.
5. Answer the four AI Calibration questions in that thread (D6).
6. Paste the section 16 prompt into Codex.
7. Say "close them" for D11 and "delete it" for D12, and Claude does both.
8. Resolve the GREEN threads in section 4 from each thread's menu, or tell Claude to resolve them.
