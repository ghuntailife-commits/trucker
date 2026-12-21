# Dispatch handoff · 2026-12-21

**Contacts release is on hold.** George requires fresh approval before anything goes live. Work outside calling hours. Migrate first, verify table population, then deploy. Anything outside the approved scope is **proposed**.

| Work | Owner | State |
| --- | --- | --- |
| Shared documentation | Codex | `docs/dispatch-shared-context` based on main. Read it from this ref until integrated. |
| Contacts | Codex | [Draft PR #1](https://github.com/ghuntailife-commits/trucker/pull/1) from `review/dispatch-contacts-workspace` into main. See [approved rules and proposed details](BUSINESS_RULES.md). |
| Independent review | Claude Code | Requested. Check local work, identify overlap and report findings before editing. |

## Revisions to compare

- Main at handoff · `7524dbde56974e92acd7d706b96961e1a49df8cb`
- Contacts at handoff · `ae73e23b7ee6911da331429e040667b90e7f7d83`
- [Preview build](https://vercel.com/ghunt/dispatch/BWnVn7CdVhqzTdRbuWg4tKJjmezj) passed for that Contacts revision. Local evidence covers 32 targeted tests in five files, a synthetic component exercise, mocked registry API and isolated PostgreSQL migration. Full provider delivery, hosted staging and both themes on real devices remain unverified.

## Release dependency

The production migration was declined. Read-only checks subsequently found no registry, synchronization trigger or restrictive Library policy from this migration. The last dry count found 777 matching records covering 775 distinct numbers. Recompute before applying. No suppression backfill was completed. No separate hosted staging branch existed at the last check.

The [migration](https://github.com/ghuntailife-commits/trucker/blob/ae73e23b7ee6911da331429e040667b90e7f7d83/supabase/migrations/20261221220000_dispatch_suppression.sql) and [acceptance plan](https://github.com/ghuntailife-commits/trucker/blob/ae73e23b7ee6911da331429e040667b90e7f7d83/docs/contacts-suppression-review.md) live on the Contacts branch. Registry outages allow voice calls with a warning. Texts and handouts still require verification. Keep Contacts unmerged while this dependency is unresolved.

## Proposed review checks

1. Compare the current PR head against main and any local Claude changes. Prioritize overlapping edits to app/page.tsx, global styles, contact actions, Library state, provider routes and migrations.
2. Inspect whether agents can access Library state outside the UI. Verify admin access, ordinary agent isolation, handout errors and history preservation with synthetic data.
3. Exercise DNC on a backup number, duplicate imports, reassignments, queued calls, reminders, incoming STOP, failed sync and unavailable registry. Confirm transfers and ordinary declines do not become agency opt-outs.
4. Check narrow and wide Contacts layouts in both themes. Verify filtering, counts, selections, keyboard access and expanded records.
5. Report blockers, evidence and unresolved decisions to George. Keep release work separate from this review.

## When release resumes

Wait for fresh approval from George and work outside calling hours. Apply the production migration and confirm table population before deploying any code. Verify the target and recovery plan. Test on an isolated copy with synthetic data first. Confirm the migration, backfill coverage, grants, RLS, trigger and service access before promoting app code. Verify Vercel production revision, then smoke-test with controlled accounts and no real customer outreach. If checks fail, pause outreach, retain suppression history and investigate before restoring an older app that could bypass restrictions.

Update this file at every handoff with owner, date, branch, tested commit, local-only changes, verification, pending migration and next step. Remove completed tasks only after logging their outcome.
