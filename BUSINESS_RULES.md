# Dispatch business rules

## Production periods

Use the production calendar in `src/rules/prodMonth.ts` for production reporting. Each period starts at local midnight and ends just before the next start. December 2026 runs November 30 through December 20. January 2027 starts December 21, 2026. When comparing months, label the period and elapsed days clearly. Calendar appointments keep their actual dates.

Monthly ALP is the usual operating view. Preserve Year and Custom options, standard and trial amounts, and the distinction between a goal and actual results. Retain sales attribution when contacts move.

## Production workflow · December 24, 2026 Central

George confirmed the workflow for T-030. Production owns one action queue for AWS sales notes and MODs. Today shows a notification linking to that queue. Do not create Today tasks automatically. A compact Home summary is proposed.

- After eApp transmission and upload, find the policy in Impact → AWS → Agent → View Application. Sort by Submitted Date and read Policy Number (Pol#) on the policy row. Preserve the meeting and signing date. A date or list position alone cannot identify a sale.
- George confirmed the agency eApps mailbox for a requested questionnaire. The exact address is in the private walkthrough. After actual delivery, record the email in the same AWS sales note under General Notes, then Save and Close. This decision grants no sending authority.
- George has seen handled MODs remain in Conservation and MODs. Treat this as an observation with possible exceptions. List visibility cannot establish who needs to act, whether a response was accepted or what ICM posted.

See [agent workflows](PRODUCTION_WORKFLOWS.md) for proposed matching, follow-up and verification rules. Release remains on hold.

## Approved scope · Contacts

This supersedes the combined PR #1. Approval of the requirements does not authorize production work. Anything outside these requirements or established behavior on GitHub main is **Proposed**.

### A · Codex · interface first

[PR #3](https://github.com/ghuntailife-commits/trucker/pull/3) preserves overview cards, work views, side panel, saved filters, configurable columns, density and review flags. Use “contacts” throughout. Read the current engine’s records and existing tags. No migration, dialing policy or ownership change. A can ship independently after Claude reviews it and George chooses to deploy.

### Separate branch · Claude · dialing, data and engine

| Situation | George’s approved behavior |
| --- | --- |
| Hardcards | Check first, before any outcome routing. Hardcards never leave the agent. Retaining ownership does not waive opt-outs. |
| Not interested | Keep Undo available for about ten minutes after the dial. Return to Library → Aged for 75 days with dials and history. Eligible for normal reassignment afterward. No permanent block. |
| Hung up | Separate tag. Stays with the agent for retries. Never route as Not interested. |
| Do Not Call | Return to the Library with the label “DNC check”. No assignment until George clears a wrong number or mistake. A texted STOP continues to block texts independently. |
| Eight unanswered dials | Rest the number seven days on the agent’s list, then dial the backup. No dialRest Library route. |
| Worn out | At 14 dials with nobody reached, move to Aged. |
| Sweep and other returns | Preserve main’s existing sweep timing and existing untouched, no-show and manual-rest rules subject to the Hardcards exemption. Preserve the durable write before removal and owner-only Library requirement when integrating. |

Claude's [PR #5](https://github.com/ghuntailife-commits/trucker/pull/5) implements this on main's model: Not interested has its own tag (`TAGS.saidNo`), Hung up keeps the legacy combined tag and stays, and Library contacts carry `dncCheck` with a Clear button for George. Contacts already carrying the legacy combined tag stay with their agent. Worn out, untouched, no-show, the 8-dial number rest and the sweep timing are unchanged. Codex reviews Claude’s branch before George deploys. Include Undo near the sweep boundary, retry behavior, backup rotation, Hardcards, failed writes, DNC check clearance, active STOP and handout eligibility. Neither A nor B ships this rules work.

### B · Suppression · later

[Draft PR #4](https://github.com/ghuntailife-commits/trucker/pull/4) covers the registry and outreach checks. One server check per dial with a timeout around 1.5 seconds. Log registry errors and allow voice calls if unavailable. This can allow a restricted number through during an outage. Recognize only STOP, STOPALL, UNSUBSCRIBE or a carrier opt-out flag. Unflagged cancel, end and quit remain ordinary messages. George can correct mistaken entries. No hardcoded owner identity in RLS.

Claude reviews the data path and checks integration with the DNC check queue. George must explicitly approve B. Work outside calling hours. Migrate first, confirm table population against current eligible numbers, verify owner access and trigger behavior, then deploy. Stop on mismatch.

### Proposed · details to confirm before B ships

- Pin the sole administrator during setup. Verify that person is George. Abort on ambiguity. Test access again after adding a second administrator.
- Retire a single source at a time, retaining correction metadata. Independent sources remain active. A new opt-out reactivates its source. Verify the separate Library clearance workflow cannot silently reverse an SMS STOP.
- Native phone links ask the server once at handoff. Texts, transfers and imports require successful registry verification. The draft applies active entries across channels. Confirm the exact scope of SMS-only requests before rollout.
- Check normalized US primary, backup and spouse numbers on handout and import. Historical ingestion uses primary or fallback backup. Review ambiguous history and wrong numbers before rollout.

## Proposed · Show patterns
Read-only analysis by resolved appointment outcome date, with observed booking calls, call notes and pre-appointment text activity. Sample thresholds, timing and keyword definitions are proposed. Never use these associations to change assignment, messaging or dialing rules.

## Proposed · AI-assisted appointment comparisons
Agent-scoped, explicitly requested analysis only. Score booking dialogue before attaching outcome labels. Do not infer personal traits, assign individual attendance likelihood or automate follow-up. Report evidence availability, group sizes and uncertainty. Model, prompts, batch sizes and eligibility thresholds remain proposed pending review. No live processing during development.

## George's clarifications · 2026-12-22

These requirements supersede earlier plans where they differ. Check [the handoff](DISPATCH_HANDOFF.md) and GitHub for implementation status. PRs #3 and #5 were combined in #6. The registry in #4 is separate.

### Approved · Policy servicing and production

- Start with the primary policy. Associated household members can also be serviced. Show each insured's active life coverage and total monthly premium across all issue years. Keep individual and household totals distinct. Separate accidental coverage. Keep declines visible as prior declines, distinguish actual lapses and exclude inactive policies from active totals. Never infer a coverage shortfall or funding status from these values. Keep George's phone-only funding expression out of all product surfaces, including AI output.
- A POS sale earns the same ALP credit as a Hardcard or Truckers sale everywhere. Count each eligible sale once. Existing policy premiums, import, review or moving a contact do not create production. Preserve existing production date, Standard, Trial and excluded-sale rules. Source filters are for deliberate analysis. Default overall totals, goals and rankings include every eligible source. Keep POS activity scope explicit.
- Retain Hung up in All active and Working. Lost deals remain addable to Today. Only George has Contact Library access.

### Approved scope · Show Patterns

Truckers first, including verified state lists. Exclude POS, Hardcards and unknown sources even when Results includes all sources for ALP. After George's benchmark, limit any further agent pilot to Austin and Gracie. This is a scope limit, not authorization for a live run. The feature design, scoring and rollout remain **Proposed**. See [validation and open questions](DISPATCH_HANDOFF.md#show-patterns).

### Approved · POS policy flags · 2026-12-22

George requested removing the separate Service review and the fixed Questions to ask from POS. Keep factual flags with their policy even when collapsed. An empty beneficiary field describes the imported data only. Preserve the separate policy-specific AI cautions, notes, referrals and household editing. Keep money and units together and give each coverage amount its own space.

### Approved direction · Show Patterns · 2026-12-22
Keep historical rates, evidence and comparisons in individual Results → Show Patterns. Surface personalized recommendations, examples and an action plan in Coaching using the same evidence and restrictions. This does not authorize live AI or broaden the Truckers cohort.

### Agency-approved automation direction · Fortnightly Impact intake · 2026-12-22
George confirmed agency approval. Start each batch from the assigned agent’s signed-in inbox. The prototype stages text for review only. Native extension use, field parity and household matching still need verification before rollout.

Prefer an authorized export with full policy details. If unavailable, evaluate an agency-approved, read-only capture in the agent’s existing signed-in session. Limit to assigned households. Reconcile every source entry and associated policy, flag conflicting repeats, partial records and weak household matches. Preview before save. Preserve history, edits and opt-outs. Never infer a lapse or delete a record because it is absent from a later batch. No credential sharing or AI inference of missing fields.

## POS coverage · 2026-12-22
George confirmed STRC10FN is 10-year renewable and convertible term. Count active coverage as term and life, exclude inactive amounts. Exact code only. Supersedes earlier uncertainty.

## POS repeat imports (George, 2026-12-22; in draft #38, not live)
- A repeat POS import keeps agent corrections, notes, results, callbacks, sales and opt-outs. It never deletes a policy or marks it lapsed because it is missing.
- Never join unrelated people on a shared phone, a shared address, or the same name and ZIP alone. When more than one household fits, the agent picks; nothing is guessed.
- Impact DO NOT CALL retires the old number and asks for a new one. It cannot come back on a later import. A number the agent entered stays.
- A real opt-out is a separate mark on the number. It is shown, never dialed, and an import never clears it.
- Save stops when a policy's household changed since the preview.

## Proposed · AIL policy dictionary (PR #41, 2026-12-22)
Approved by George: STRC10FN is term (exact code only); LWLR and RWLR are whole life (form 21000, 4.5% CV). Definitions in the dictionary never change a total by themselves. **Proposed**: count whole life, term and accidental as AIL's plan list describes an exact code (coverage.ts `SOURCE_EXACT_APPROVED`, off). Unknown codes stay visible and out of totals, never defaulted to whole life. Codes AIL's list does not define (RATED, PERM TABL, AP1GO, NOWOP, CHR, SPR...) stay unknown until an AIL source or George defines them.

## 2026-12-22 · Impact phone fields · George confirmed
“DO NOT CALL” in an Impact policy phone field means the number was wrong and needs replacement. Flag that phone slot for correction, never dial the invalid number or suppress the entire household because of that marker. Keep valid alternatives and agent corrections on reimport. Actual contact opt-outs, Library DNC checks and SMS STOP remain independent.

### Show Patterns AI eligibility · George · 2026-12-22
A call qualifies only when one Truckers contact, still on the agent's list, holds the number and nobody in a POS household does, including additional household numbers. The call itself must match the booking. When its completion time is on file, transcript arrival time cannot override it. Ambiguous evidence is unknown. George approves any live or paid run separately.

## 2026-12-22 · Proposed · Correct a mistaken Dispatch opt-out

George to approve permissions. Suggested flow: agents request review from the blocked number. Only an authorized agency admin may correct a specific mistaken internal entry. Show masked number, scope, original event, date, actor and competing blocks. Require evidence of the entry error, written reason and confirmation. Block stays active while pending. Record an immutable correction referencing the original event, actor and time. Reject stale changes and recheck all active blocks across agents on the server. Keep blocked when uncertain. No clearing customer opt-outs, carrier STOP, library restrictions or another independent event. No automatic call, text, queue addition or reimport override. No control enabled until server enforcement and George's approval.

## 2026-12-22 · George approved 14 senior codes and retained POS dispositions

Include the in-force face amounts of these exact codes in POS whole-life totals: SRGWLFN, SRGWLFS, SRGWLMN, SRGWLMS, SRGWLUN, SRGWLUS, SRWLFN, SRWLFNWA, SRWLFS, SRWLFSWA, SRWLMN, SRWLMNWA, SRWLMS, SRWLMSWA. Preserve graded plan descriptions. A face amount does not establish the benefit payable during a graded period. No other new classification approved. SOURCE_EXACT_APPROVED stays false. Keep unknown and held Select Life codes visible for verification and out of totals.

POS keeps Not interested and the Refused grouping for ordinary declines. Do not add a Do Not Call disposition button to POS. A genuine request to stop calls remains a separate opt-out via existing controls, with all blocks preserved. Impact's DO NOT CALL phone marker still means a wrong number needing replacement.

## 2026-12-29 · George · POS call guide (T-045)
- A term conversion doesn't require the next-morning verification call.
- Don't hide the script when every number is on Do Not Call. This allows no calls to blocked numbers and doesn't change a client's own opt-out.
- A missing cease date on the accidental line doesn't hold the ADB match.
- "You'll never have to revisit this again" may be said on a full match that involves graded coverage. The graded schedule stays in the script.
- Years in good standing don't open up the legacy plan. It is only a line in the script.

## 2026-12-29 · George · Graded clients and the underwriting bot (T-045)
- A client with graded whole life almost always gets the inflation and final expense brief, not the ADB match. Agents may still pick another brief.
- AIL's rules and limits are the agent's judgment. Show them in fine print. Don't block with them.
- Running the underwriting bot for an existing client is the agent's discretion, also when the amount changes. "Our system shows you approved" still needs a clearance.
