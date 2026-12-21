# Dispatch handoff · 2026-12-21

GitHub main is authoritative. Codex leads interface and usability. Claude leads dialing rules, data and engine. Each reviews the other’s branch before George deploys. No direct pushes to main. No production action without George’s OK.

## Files reserved before the split · Codex

- A · review/contacts-interface · app/globals.css, app/ui/{contacts,contactsNext,contactDisplay,contactInsights,contactActions}.tsx, src/contacts/signals.ts and test/contactSignals.test.ts. Interface first, no schema dependency.
- B · review/contacts-suppression · supabase/migrations/20261221220000_dispatch_suppression.sql, src/suppression/{rules,client,server}.ts, app/api/suppression/route.ts, app/api/{twilio/{voice,sms-in,bridge-twiml},quo/{send,webhook},telnyx/events}/route.ts, src/twilio/sendText.ts, src/live/kvStore.ts, app/page.tsx, app/ui/{contacts,library,suppressionRegistry}.tsx, src/app-store/useLibrary.ts, test/suppression.test.ts and docs/contacts-suppression-review.md. Draft for Claude review. Coordinate shared files before integration.
- Handoff · docs/dispatch-shared-context · CURRENT_WORK.md, BUSINESS_RULES.md, DEVELOPMENT_LOG.md, PROJECT_CONTEXT.md, AGENTS.md and CLAUDE.md.
- Claude · claude/dialing-rules ([PR #5](https://github.com/ghuntailife-commits/trucker/pull/5), awaiting Codex review, George chose to wait for it before go-live) · src/rules/{tags,engine}.ts, src/library/{resting,library}.ts, src/app-store/useDialer.ts (rest sweep), app/ui/library.tsx (DNC check pill), src/help/guide.ts, test/resting.test.ts. **Overlap:** B also touches app/ui/library.tsx and useLibrary.ts, so rebase B on PR #5 after it merges.
- Claude owns outcome tags, sweep timing, durable returns, assignment and Library lifecycle. No changes to Claude’s branches.

PR #1 combines old work and must not ship. Review each replacement against main. B requires fresh approval outside calling hours, migration and population verification before app deployment. Prior migration was declined. Recheck schema and coverage at release. Unapproved work is Proposed.
