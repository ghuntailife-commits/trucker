# Dispatch business rules

## Production periods

Use the production calendar in `src/rules/prodMonth.ts` for production reporting. Each period starts at local midnight and ends just before the next start. December 2026 runs November 30 through December 20. January 2027 starts December 21, 2026. When comparing months, label the period and elapsed days clearly. Calendar appointments keep their actual dates.

Monthly ALP is the usual operating view. Preserve Year and Custom options, standard and trial amounts, and the distinction between a goal and actual results. Retain sales attribution when leads move.

## Contacts release candidate

The following describes [PR #1](https://github.com/ghuntailife-commits/trucker/pull/1). Check [current work](CURRENT_WORK.md) for rollout status.

| Situation | Expected handling |
| --- | --- |
| Active leads, callbacks and appointments | Keep actionable records with the agent. Respect the promised time. |
| Presented, follow-up, lost deal or client | Preserve history and use dedicated views. A past presentation alone does not authorize recycling. |
| No-show | Keep for recovery until five tries or 14 days since the latest relevant timestamp, subject to exclusions. |
| Pause | Keep assigned and temporarily out of normal calling. |
| Rest or eligible aging | Remove from agent Contacts and return to the admin Library. Preserve notes, source, history and rest eligibility. Aged records stay in Aged after rest expires until handout. |
| Hung up | New explicit hang-up outcomes return for rest without a permanent DNC. |
| Not interested | New explicit declines return with a Library restriction against normal handout. Avoid inferring an explicit decline from ambiguous legacy tags. |
| Do Not Call | Block the destination agency-wide and return explicitly marked records as restricted. Undoing a local action does not clear the registry. |
| Given to another agent | Exclude the old assignment. A transfer alone must never trigger DNC. |
| Bad number | Route for number correction. A bad number alone is not consent withdrawal. |

Default aging rules in `src/library/resting.ts` include 14 dials on an untagged lead with a number, or at least nine dials with 14 idle days on eligible records and no future scheduled action. Ordinary rest defaults to 75 days. A recent dial can delay return processing by ten minutes. Automatic aging excludes Hardcards. Explicit rest and routed outcomes are checked earlier. Preserve the distinction between immediate visibility and asynchronous return processing.

## Ownership and outreach

Only George as admin should see the Contact Library and full suppression registry. Enforce at storage and API boundaries as well as navigation. Preserve assignment and sales history, and avoid duplicate ownership during transfers.

The candidate normalizes ten-digit numbers and an optional leading US country code. Import and handout checks consider primary, backup and spouse numbers. Outbound checks apply to the actual destination. The historical backfill uses the primary number or fallback backup, so review ambiguous legacy cases separately. The registry has no automatic expiry. An inbound START does not erase a restriction. Keep provider opt-outs, internal restrictions and external compliance requirements distinct.

Review `src/suppression/`, `src/library/`, `src/app-store/useLibrary.ts`, `src/rules/engine.ts`, `test/contactsWorkspace.test.ts` and `test/suppression.test.ts` together when changing these rules.
