# Dispatch engineering guide

Read [current work](CURRENT_WORK.md) first, then the [shared workflow](WORKFLOW.md) and [engineering guide](PROJECT_CONTEXT.md). Check [business rules](BUSINESS_RULES.md) and [design direction](DESIGN_SYSTEM.md) for the relevant scope. Use the newest [log](DEVELOPMENT_LOG.md) entries to reconcile decisions.

Dispatch is an insurance agency CRM at dispatchdialer.com. The repository name is trucker. Agents work daily queues, record outcomes, schedule presentations and track annualized life premium (ALP). George administers contact inventory. Speed matters during consecutive calls, and ownership and historical reporting must survive contact moves.

## Start with the source

| Area | Entry points | What to trace |
| --- | --- | --- |
| App and UI | `app/page.tsx`, `app/ui/`, `app/globals.css` | Navigation, actions, theme and responsive layout |
| Call outcomes | `src/rules/engine.ts`, `src/rules/tags.ts`, `src/rules/config.ts` | Dialer action, resulting tag, next eligible date and log |
| Contacts | `app/ui/contacts.tsx`, `src/contacts/dialList.ts` | Agent visibility, filtering, selection and dialability |
| Library | `src/library/resting.ts`, `src/library/library.ts`, `src/app-store/useLibrary.ts` | Return eligibility, history merge and handout |
| Persistence | `src/live/kvStore.ts`, `src/live/server.ts`, `supabase/migrations/` | Supabase state slices, identity and access policies |
| Performance | `app/ui/homeExec.tsx`, `src/rules/prodMonth.ts` | ALP ranges, goals, dates and comparisons |
| Scheduling | `app/ui/appointments.tsx`, `src/calendar/moveDay.ts` | Conflicts, rescheduling and local time |
| Communications | `app/api/`, `src/twilio/sendText.ts` | Server checks, webhooks and provider delivery |

The app uses Next.js, React, TypeScript and Supabase. GitHub hosts code, Vercel builds previews and production, and the database has its own migration history. A green preview proves a build completed. Check the actual target database and deployed revision separately.

## Working together

Claude Code leads UI/UX design and full-stack implementation. Codex contributes design ideas early and independently reviews the rendered experience and engineering. George owns business decisions and final release approval. Use [WORKFLOW.md](WORKFLOW.md) for roles, review and release. Fetch origin/docs/dispatch-shared-context for handoffs and origin/main for code.

1. Run `git status --short --branch`, `git rev-parse HEAD` and `git remote -v` locally. Keep any embedded credentials private. Confirm the remote is ghuntailife-commits/trucker before fetching.
2. Run `git fetch origin`. Compare local work, `origin/main`, the relevant feature ref and the handoff snapshot. Use `git diff --stat origin/main...origin/<branch>` with the actual branch name. Read both committed and uncommitted changes before proposing edits.
3. Record the owner, scope and files in CURRENT_WORK.md on the shared branch. Link to the feature PR. For concurrent work, share the branch or PR and resolve ownership before editing the same logic. Local notes are invisible to other checkouts.
4. Use the repository package scripts in an isolated checkout with test configuration. Run `npm test`, `npm run typecheck` and `npm run build` for app changes. Use `npm run dev` for UI checks. Record subsets, skipped checks and failures accurately. See [rule checks](docs/TEST-CHECKLIST.md).
5. Update [current work](CURRENT_WORK.md) and append [a log entry](DEVELOPMENT_LOG.md). Keep both agents’ entries when merging. Link the code commit or PR, list pending database work and identify the next action. Verify the branch is current before release.

## Source of truth

Use the latest owner instructions for scope, GitHub refs and diffs for code, Supabase for actual schema state and Vercel for deployment status. Treat this documentation as a dated handoff. If facts disagree, report the mismatch and resolve it before acting. Neither assistant automatically receives the other’s chats or local edits.
