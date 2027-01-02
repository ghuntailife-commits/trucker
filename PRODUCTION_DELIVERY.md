# Dispatch Production sprint · MOD letters and delivery

T-030 · December 24, 2026 Central · Proposed · [Draft #75](https://github.com/ghuntailife-commits/trucker/pull/75) on HOLD · [Agency workflow](PRODUCTION_WORKFLOWS.md) · [Broader sprint](SPRINT_2026-12-24.md)

## Claude kickoff · accepted December 24

> Start a new Dispatch Production sprint thread for T-030. In ghuntailife-commits/trucker fetch docs/dispatch-shared-context. Read the latest CURRENT_WORK.md handoff, WORKFLOW.md, CLAUDE.md, TASKS.md, PRODUCTION_WORKFLOWS.md and PRODUCTION_DELIVERY.md. Check main and draft #75 first. Keep one writer on #75 and leave Agency discovery in its existing conversation. Start with synthetic regression tests for two MODs on one policy, persistent completed rows and a timeout after ARC. Implement the isolated queue logic and tests in the private preview if ownership is clear. If another session owns those files, work in an isolated test-only branch and report the handoff. Preserve the questionnaire and ICM blockers. Return the exact head, tests, risks and visual evidence for changed screens. No live data, external actions, activation, merge or deployment.

**Production sprint — MOD letters and delivery** is active in the Claude DISPATCH project. It owns the isolated module and tests. Improve the Results page remains the sole writer on draft #75. Codex continues Agency discovery and independent review. See [current work](CURRENT_WORK.md) before editing. This overrides the conditional branch choice in the original prompt above. Use the latest verified #75 as the isolated base and keep portal actions disabled.

## What the agent should see

Select a requirement in Production. Show the insured, policy and MOD above the original letter. Put the deadline, exact pending requirements and one next action next to the letter. Keep the agent’s working copy editable and the original unchanged. Keep the destination visible at final review. On a phone, provide direct links between queue, letter and response.

- A note-only case opens a draft against that specific MOD. An eApp questionnaire, AWS note and Impact MOD reply have different destinations.
- For a COD, check pending status and the exact terms. Prepare the call details and supporting evidence. For the first release, let the agent complete the authorized carrier process. After a verified ARC receipt, draft a separate Impact follow-up referencing that confirmation. Require its own review and evidence. Never infer that filing it settled the case.
- For a possible RT99, compare the original offer, current premium, optional coverage, deadline and return instructions against the printed letter. Highlight missing figures and discrepancies. Let the agent prepare notes. The client decides. Preserve the form, election and required signatures separately. Keep the item visible through signature review.
- Default sort by Complete By, then by verified amount at risk. Show undated urgent items separately. Count distinct requirements but sum verified exposure once per impacted policy and period. Keep exposure estimates separate from ICM credit. Today opens the same queue. A Home summary remains proposed.

## What was verified on December 24

| Source | Evidence | What remains open |
|---|---|---|
| Impact Mobile → Conservation and MODs → Me → Completed → item | A completed item exposed Print Letter, Add Attachment, Notes/Call History and Attachments. George describes Print Letter as a way to understand a MOD and find RT99 options. | Preview did not open in the research browser. Output type, document fields, identifiers, revisions, editable regions and availability for other statuses are unverified. A completed item proves history can be viewed. It does not establish how every handled item is listed. |
| Impact → Agent Resource Cntr → [Policy Issue](https://arc.impact.ailife.com/Views/Pi_home.aspx) | ARC lists [RT99](https://arc.impact.ailife.com/userfiles/files/forms/pi/rt99.doc) separately as a Word form for an optional reduced face amount. | Only the listing and link were verified. Inspect the current template and case instructions before any field mapping. Never assume an RT99 substitutes for L-86, a COD or another amendment. |
| ARC → Policy Issue → [Submission of Delivery Requirements](https://arc.impact.ailife.com/views/pi_draftcod2) | Only pending applications. Choices include COD Only, Signed Amendment Only and COD AND Signed Amendment. A recode requires authorized personnel or the signed recode request attached. A direct-to-bank-draft change requires signed bank authorization. The form has copy and attachment fields. | Verify eligibility independently for this application. A pending MOD by itself is insufficient. The delivery route is separate from taking payment. No submission, response format, automation entitlement, receipt lookup or write interface verified. Use the authorized launcher if the deep link fails. |

## Build and test now

1. **Identify the case.** Preserve AWS Policy Number as text, separately from application ID. Submitted Date helps find the source row. It cannot identify an insured. Check carrier, authorized agent, writing agent, client, insured, policy, requirement identity and source revision. Allow two independent requirements per policy. If any required key is missing, ambiguous or stale, hold for review. Never let an arbitrary uploaded name, number or date select a client.
2. **Protect the document.** Stage an agent-initiated private upload on the selected requirement. Verify the source and file type, examine it safely and quarantine uncertain files. Preserve original bytes, digest and provenance. Record the text, field locations and any parsed values as tentative. Show changes between revisions. Expire any approval when content, evidence, actor or target changes. Scope each read and download to authorized users. Require retention controls and encryption before any real upload. Keep letters out of shared Spotter resources, AI services, logs and notifications.
3. **Use distinct states.** Needs review → Draft → Approved for this revision → Attempt recorded → Receipt verified → Waiting for carrier → Confirmed. Track each action separately. Timeout, session expiry after a possible submission or interrupted write moves to Verify receipt. Block another attempt until a human or an approved provider lookup establishes what happened. Only verified non-delivery plus fresh approval allows a new attempt. Repeated visibility, disappearance and a matching balance never establish clearance. Explicit correction on the current item can reopen work without repeating a confirmed COD.
4. **Keep authority narrow.** For a possible future note submission, verify carrier permission, delegated identity, current assignment, exact destination and note, attachment set, an expiring single-use approval, a durable attempt and independent acknowledgement. Stop for reauthentication or any mismatch. Keep signing, customer decisions, bank authorization, recoding, payment and final delivery submission with the authorized people. Leave all portal writes disabled during this sprint.

## Integration choices to test in parallel

| Need | First choice | Useful fallback |
|---|---|---|
| Unattended reads when the computer is off | Establish whether Impact and ICM offer a sanctioned API, scoped scheduled export or secure transfer with stable identifiers, corrections and coverage markers. | Evaluate permitted hosted read-only access per source. Measure completeness, session continuity and reauthentication separately. A successful login does not verify a write route. |
| Obtain a letter during normal work | Test Print Letter on an approved fictional or fully redacted case. Classify print view, file download or other output. Record which identifiers actually exist. | If the agent can save a document, start with a deliberate attachment to one open case. Consider an optional browser helper only after verifying permitted origins and controls. A local helper requires an active device. |
| Answer a requirement | Agent reviews the working copy and finishes on the verified carrier screen. Validate from history before closing the step. | Where authorized, prefill a single matched destination and leave the final click to the agent. If identity, current terms or history cannot be verified, keep the action manual. |

Existing implementation boundaries on main 1eadf74 matter. The POS import helper in `tools/impact-import` targets the lead inbox. Its tab-selection safeguards are useful, but a MOD would need separate authorization and matching. The shared ARC upload endpoint in `app/api/arc/upload/route.ts` is inappropriate for private letters. Review text extraction in `src/arc/linksServer.ts` only in an isolated path. Never reuse automatic signing behavior for these forms. The email sender does not submit carrier notes.

## Independent replay check

On December 24, Codex executed the queue and next-action functions from #75 head 1814277 in Node 24 using its synthetic acceptance fixture. Copy the older open `mod` row. Clear the current `mod` at day zero, then add `mod2` on the same deal with a due date of day four. Pass the explicitly cleared row, its stale day-minus-one observation due on day two and the independent open row to the queue in all six permutations.

Expected one action on one policy, with `mod2` first. All six runs returned two actions with the stale `mod` first. Posted gross and net stayed at the fixture values. Removing the stale row passed. An open `mod` on a different policy also correctly survived a clearance on the first policy. Preserve those two controls. Never deduplicate solely by an action ID across policies, use input order as authority or let an old observation override explicit clearance.

## Acceptance evidence

- Reject wrong insured, owner, writer, MOD, changed amount, missing identifier, duplicate field, blank page, mismatched revision or wrong destination. Require a second review on edits. Keep the original immutable.
- Check two MODs for one policy, two insureds per household, reverse-order events, a listed but completed item, a missing row, a newer correction, and a separate ICM adjustment. Maintain one task source with no duplicate Today entry.
- Block issued or unknown applications from COD. Cover note-only and optional RT99 separately. Hold combined documents for human review. Check both recode evidence paths and missing bank authorization.
- Simulate two workers, a restart after an interrupted attempt, reconciliation, duplicate receipt and confirmation for another case. One ARC receipt may suggest a new note. It must never trigger a second COD.
- Keep the existing [#75 review findings](PRODUCTION_WORKFLOWS.md) open until independently verified on the new commit. Include desktop 100% and 67%, phone, day and night, keyboard, long text and concurrent draft scenarios.

Codex independently exercised a fictional SQLite journal with 33 passing tests and a fixed invented PDF with 7 passing intake tests. The separate offline interface passed interaction and layout checks in both themes at desktop 100% and 67% and widths 780, 390 and 320 pixels in WebKitGTK. These experiments use assumed trusted identities and receipts. They do not prove live PDF parsing, secure storage, delivery, exactly-once processing by a carrier, or rendered behavior in #75. No real records, signatures or submissions belong in the fixtures.
