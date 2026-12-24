# From written sale to posted production

George's source map, 2026-12-24 UTC · [Directory](SOURCE_DIRECTORY.md) · [Results](RESULTS_MASTER_PLAN.md) · [ICM reconciliation](ICM_PRODUCTION_RULES.md)

Use this procedure to research an individual policy. This is a proposed Dispatch workflow. Impact, AWS and Mobile Conservations paths below are owner guidance, pending direct screen verification. Do not assume every event occurs for every policy or that events arrive in chronological order.

| Milestone or evidence | Where to look | What to retain in the authorized application |
|---|---|---|
| Written | Dispatch → Results → Sales | Original sale date, source, writer, Standard/Trial, original ALP and separate policy identity for each insured. |
| Submitted | [Impact](https://impact.ailife.com/home) → Submitted Policies | Match the application or policy and writer. Capture submitted date and visible processing status. Disregard “Rejected Banks” entirely for this workflow. |
| SGA approval | Impact → Submitted Policies → relevant record | Capture actual SGA approval date when shown. Leave missing dates unknown. Approval is not proof of posting. |
| Case context | AWS → sales notes | Read dated updates for the matched sale. Capture the relevant milestone, outstanding action, owner and source reference when available. |
| Requirements and bulletins | Mobile Conservations → MODS → applicable MODS/bulletins | Check throughout processing, especially for delays. Track posted date, requirement, deadline if provided, latest response, resolution and supporting reference. Keep open items visible until confirmed resolved. |
| Hold or release | ICM → Weekly Submit | Distinguish held, immediate release and release from hold. Preserve both submit and production dates. |
| Credit or adjustment | ICM → Weekly Advance Details, Weekly Advance and MTD Production | Match the policy and credited amount in detail. Reconcile against the correct agent, posting period and scope. Totals alone do not identify which case posted. |
| After posting | Follow later ICM runs, AWS sales notes, MODS and Impact AP&P as applicable | Record revisions, later losses, reopens and quality separately. Never overwrite original sale or a prior posted snapshot. |

## Practical handling

- Model milestones, open requirements and actual financial postings separately. An approved policy can have an open bulletin and no posting. Show “SGA approved · awaiting ICM” alongside the action. If an ICM check has not occurred, say “Posting unverified.”
- Record event time separately from time observed, source, actor and last check. Order by event date and keep correction history. Use verified policy identifiers and writer across systems. Send uncertain matches to review. Never match solely by name, phone or premium.
- Ignore Impact’s “Rejected Banks” for timeline events, prioritization, warnings, follow-ups, eligibility and production math. This exclusion is specific to that indicator. Honor independently confirmed ICM returned premium and other credited transactions.
- Missing rows, delayed sync and a zero-dollar posting are different. When delayed, check AWS and MODS before assuming a cause. Preserve unresolved conflicts and use ICM for posted credit. No automatic client contact.
- Proposed UI in the existing Sales side panel: dated timeline, source badges, latest outstanding requirement, next action, and elapsed days from written → submitted → SGA approved → ICM posted where dates exist. Mark missing stages and never invent a posting date. Filter by awaiting approval, open MODS, held, approved awaiting ICM, posted and revised.
- Keep private case identifiers and full note/bulletin text out of shared docs, screenshots and test data. Review access and minimize retained information before implementation.

## Synthetic acceptance case

A fictional policy is written Monday, submitted Tuesday, approved Thursday, has a Friday MODS request and a Monday AWS response. It appears Wednesday in ICM detail. Keep the request open until resolution is confirmed. Count credited ALP once on the ICM record. A Rejected Banks indicator alone changes nothing. A later genuine signed ICM reversal creates a new dated adjustment.
