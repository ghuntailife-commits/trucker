# Dispatch development workflow

Effective December 23, 2026. This replaces the old frontend and backend ownership split. George's latest instructions for a task take priority. The shared documentation branch is `docs/dispatch-shared-context` in [ghuntailife-commits/trucker](https://github.com/ghuntailife-commits/trucker).

## Start or resume

Use [THREADS.md](THREADS.md) to locate the existing Claude conversation, outstanding decisions and paused work. Update it when a job changes hands.

1. Fetch the latest shared branch. Read the opening and newest relevant entry of [CURRENT_WORK.md](CURRENT_WORK.md) first. Use the PR number to find earlier decisions. Then read this workflow and the matching [Claude](CLAUDE.md) or [Codex](AGENTS.md) guide. Use [project context](PROJECT_CONTEXT.md), [business rules](BUSINESS_RULES.md), [design](DESIGN_SYSTEM.md) and [recent log](DEVELOPMENT_LOG.md) as needed.
2. Verify the repository, local changes, current main, active branch, PR base and exact head, including comments and checks. Fetch the docs separately from the code. With Git use `git fetch origin main docs/dispatch-shared-context` and `git show origin/docs/dispatch-shared-context:CURRENT_WORK.md`. With a connector, specify the branch explicitly. Never switch away from someone else's work.
3. Resume the requested task from the last verified decision. State what's changed, who's editing and the next useful action. Do not ask George to reconstruct a thread or paste a diff that GitHub already has. If the handoff conflicts with the code, identify the mismatch before acting.

## Every session, every thread

For Results, POS, ICM or policy research, read the [source directory](SOURCE_DIRECTORY.md), [policy lifecycle](POLICY_LIFECYCLE.md) and [Results plan](RESULTS_MASTER_PLAN.md). Record new locations, dates, evidence, exceptions and unresolved conflicts in the relevant shared topic before handoff. Keep private records out of GitHub.

1. Read CURRENT_WORK.md (newest entry), [TASKS.md](TASKS.md) and [THREADS.md](THREADS.md).
2. Find your thread's rows in TASKS.md; work the top one unless George says otherwise.
3. Verify the branch, PR head and main before editing. Check TASKS.md and open PRs for anyone touching the same files.
4. Record decisions George makes in BUSINESS_RULES.md (rules) or TASKS.md (status) in the same session.
5. Update your TASKS.md rows after each milestone: status, last verified, next action.
6. Ask for review with one compact handoff (format below) and the task ID.
7. Before stopping, make sure nothing unique lives only in the chat or on local disk.

## Who does what

| Owner | Default responsibility |
| --- | --- |
| George | Sets goals, decides business rules and consequential tradeoffs, approves production releases and assigns a release operator. |
| Claude Code, preferably Opus 5.6 | Leads design and implementation end to end. Owns the feature branch, visual direction, interaction flows, frontend, backend, data and AI work, tests, screenshots and corrections. |
| ChatGPT / Codex | Product and design partner from the start. Proposes concrete UI improvements, critiques rendered work, writes independent tests and verifies code, usability, data integrity, cost and release readiness. Can execute and verify a release when George assigns it. |

One implementation owner edits a feature at a time. Codex may make independent local prototypes, tests and suggested patches. Claude incorporates accepted changes on the feature branch unless George explicitly transfers ownership. If Codex implements a change, Claude independently reviews it. No assistant approves its own work for production.

## Short path from idea to release

1. **Define the task once.** Record the user, action, current friction, desired outcome, what must stay unchanged, scope, owner and affected files. Keep the current entry short. Put detailed acceptance criteria in the PR. A task may begin with either assistant.
2. **Design together early.** For meaningful visual work, Claude shares a rough rendered state or layout direction. Codex contributes up to three specific changes with a reason and a way to check each one. For example, keep the selected contact visible after a save, align monthly premiums, or move the next action above the mobile fold. Explore alternatives only when the tradeoff matters. Claude can continue with reversible work while feedback is pending. Small fixes can go straight to implementation and review.
3. **Build and test.** Claude keeps one feature branch and a draft PR. Use fictional data and mocked providers. Run focused tests during iteration. For a release candidate run the full suite, typecheck and local production build. Record failures, skipped checks and scope honestly. For visible changes attach screenshots as described in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
4. **Review the specified revision.** Codex verifies the diff independently and exercises the affected workflows. Review design alongside correctness. Put release blockers first, then optional polish. Give each finding a stable ID, location, synthetic reproduction, expected and actual result, and acceptance test. Bundle findings in one handoff. A green build alone does not establish safe behavior.
5. **Correct and recheck.** Claude maps every finding ID to the fix, test and new SHA, or explains a disagreement with evidence. Codex starts with the change since the reviewed SHA, reruns prior reproductions and checks new interactions. Broaden review for base changes, shared logic, permissions, data, costs or regressions. Reuse unchanged evidence only with its original SHA and scope. Do not repeat a completed review of the same SHA without new evidence or a new request.
6. **Release only on George's authorization.** PASS means ready for the stated scope. HOLD lists remaining blockers. Neither authorizes a release. Verify the approved scope and revision still match. Respect separate limits on migrations, paid AI, messages, flags and data changes. The assigned operator verifies the deployed revision and critical paths, reports untested areas and records rollback instructions. Distinguish preview, merged, deployed and verified.

## Handoff that travels with the work

Use one compact entry per change of owner, review result or release state. Append to [CURRENT_WORK.md](CURRENT_WORK.md) on the shared branch and link the PR for details. Append evidence and decisions to [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md). Preserve concurrent entries by fetching again before writing. No sensitive records, keys, raw transcripts or environment values.

> **PR / feature · status · owner → next owner**
> Branch and exact head · base SHA · previous review SHA
> Goal and constraints · changed files or diff link
> Screenshots or preview · tests run / skipped · outstanding risks
> Finding IDs resolved / open · decisions needed from George
> Next action · release authorization and actual deployment state

When asked to resume, a short message such as “Review Dispatch #26 against the latest handoff” is sufficient once the assistant has repository access and this guide. Neither assistant monitors GitHub or receives the other's chats automatically. A human starts each session. Keep long prompts for new requirements or genuine ambiguity.

## Suggested improvements to pilot

- Use the same fictional contacts, dates and viewport sizes for before and after captures. Compare the number of actions and whether selection, scroll position and keyboard focus survive.
- Share a link to one PR evidence section. Capture screenshots and run tests in parallel when independent. Use the reviewer's time for high-risk behavior and details a screenshot cannot establish.
- After two updates, compare review rounds, repeated findings and time from first preview to verified release. Only automate recurring chores that measurably slow the team. No CI, notification, deployment or access changes are implied.


## On-demand screenshot review · pilot #64

Claude and Codex can use the same [visual review guide](https://github.com/ghuntailife-commits/trucker/blob/review/visual-checks/scripts/visual-review/README.md) without merging the tool. Keep the tools checkout separate. Claude runs the affected screen on the feature checkout with --before pointing at a prepared base checkout. For Show Patterns use `node ../dispatch-review-tools/scripts/visual-review/run.mjs --page patterns --expect-ai --before ../dispatch-before` from the feature root. Use --page coaching without --expect-ai for Coaching.

Share one standalone index.html and the short review.md summary with the PR evidence when authorized. Keep generated artifacts out of Git. Record both SHAs and any local changes. Codex can reproduce from those SHAs without George relaying screenshots. Both assistants should point out worthwhile design improvements. Prioritize action visibility, hierarchy, chart readability and phone usability. Separate blockers from optional polish. Verify important states outside the captured viewport manually. Report simulated zoom and mobile accurately. Use manual screenshots when a screen lacks a recipe. Never treat a green capture as release approval.
