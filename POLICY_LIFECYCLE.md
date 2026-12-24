# From written sale through post-credit follow-up

George's source map, 2026-12-24 UTC · [Directory](SOURCE_DIRECTORY.md) · [Results](RESULTS_MASTER_PLAN.md) · [ICM reconciliation](ICM_PRODUCTION_RULES.md)

Submitted → AWS sales notes (initial underwriting review) → notes cleared → SGA approval → ICM upload → confirmed posting. Track gross and net from ICM. Banking or further underwriting can trigger MODS after upload, even a month after net credit. Keep open MODS visible independently of financial status.

Use this procedure to research an individual policy. This is a proposed Dispatch workflow. Impact, AWS and Mobile Conservations paths below are owner guidance, pending direct screen verification. Do not assume every event occurs for every policy or that events arrive in chronological order.

| Milestone or evidence | Where to look | What to retain in the authorized application |
|---|---|---|
| Written | Dispatch → Results → Sales | Original sale date, source, writer, Standard/Trial, original ALP and separate policy identity for each insured. |
| Submitted | [Impact](https://impact.ailife.com/home) → Submitted Policies | Match the application or policy and writer. Capture submitted date and visible processing status. Disregard “Rejected Banks” entirely for this workflow. |
| Initial underwriting | AWS → sales notes | Check after submission. Record any requested action, date, response and clearance if documented. Missing notes alone do not prove clearance. |
| SGA approval | Impact → Submitted Policies | After sales notes clear, record actual SGA approval date when shown. |
| ICM upload | ICM → Weekly Submit | Verify separately from SGA approval and financial credit. |
| Hold or release | ICM → Weekly Submit | Distinguish held, immediate release and release from hold. Preserve both submit and production dates. |
| Credit or adjustment | ICM → Weekly Advance Details, Weekly Advance and MTD Production | Match the policy and credited amount in detail. Reconcile against the correct agent, posting period and scope. Totals alone do not identify which case posted. |
| Conditional follow-up after upload | Mobile Conservations → MODS → MODS/bulletins | Banking issues or deeper underwriting findings may arise before or after credit. Record date, reason, deadline, owner, response and verified resolution when available. Continue checking posted cases. |
| After posting | Follow later ICM runs, AWS sales notes, MODS and Impact AP&P as applicable | Record revisions, later losses, reopens and quality separately. Never overwrite original sale or a prior posted snapshot. |

## Practical handling

- Model milestones, open requirements and actual financial postings separately. An approved policy can have an open bulletin and no posting. Show “SGA approved · awaiting ICM” alongside the action. If an ICM check has not occurred, say “Posting unverified.”
- Record event time separately from time observed, source, actor and last check. Order by event date and keep correction history. Use verified policy identifiers and writer across systems. Send uncertain matches to review. Never match solely by name, phone or premium.
- Ignore Impact’s “Rejected Banks” for timeline events, prioritization, warnings, follow-ups, eligibility and production math. This exclusion is specific to that indicator. Honor independently confirmed ICM returned premium and other credited transactions.
- Missing rows, delayed sync and a zero-dollar posting are different. For a pre-approval delay, check AWS sales notes first. After upload, check ICM and any MODS. Preserve unresolved conflicts and use ICM for posted credit. No automatic client contact.
- Proposed UI in the existing Sales side panel: dated timeline, source badges, latest outstanding requirement, next action, and elapsed days from written → submitted → AWS cleared → SGA approved → uploaded → posted where dates exist. Mark missing stages and never invent a posting date. Filter by AWS action needed, awaiting approval, open MODS, held, approved awaiting ICM, posted and revised.
- Keep private case identifiers and full note/bulletin text out of shared docs, screenshots and test data. Review access and minimize retained information before implementation.

## Synthetic acceptance case

A fictional policy is submitted January 2, clears AWS sales notes January 3, receives SGA approval January 4 and uploads to ICM that day. Gross and net credit appear January 6. A February 6 underwriting MOD opens. Display “Netted · MOD open” with the action and due date. Preserve the January credit and close. Resolving the MOD clears the action only. If ICM later posts a reversal, record that signed change once. Also test a case with no MOD and a banking MOD after upload but before credit. Neither requires a MOD to post.
