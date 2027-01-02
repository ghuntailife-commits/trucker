# Production · What an agent needs to do next

T-030 · December 24, 2026 Central · Proposed · [Source map](SOURCE_DIRECTORY.md) · [Accounting](ICM_PRODUCTION_RULES.md) · [Case lifecycle](POLICY_LIFECYCLE.md) · [Private draft](https://github.com/ghuntailife-commits/trucker/pull/75)

George described the manual process on December 24. The sections below distinguish his process, labels verified in Impact, and proposed product behavior. Use fictional records for development. Keep all user records, screenshots of real data, authentication observations and contact details out of this repository. Claude owns implementation. No live connection, release or submission is authorized.

See [MOD letters and delivery](PRODUCTION_DELIVERY.md) for Print Letter, the separate RT99 link, pending-only delivery requirements, a proposed agent review flow and independent tests. The agent must verify the current requirement and exact destination. Retain the original and version drafts separately.

## One sale, multiple insureds

**Results** answers when the agent made the sale. In the current workflow the agent transmits the eApp and uploads it to Impact before marking Sold. Use the meeting and signing day for the close. Capture original Standard or Trial ALP, source, writer, and each insured component once. Preserve prior values through a No prod edit, lost business, change in premium, or later correction.

**Production** follows that sale into Impact and ICM. Record the agent's report of submission separately from carrier verification. A historical Sold row alone does not supply the time of transmission. Keep the actual application date, confirmation date, SGA date, ICM run date, ICM credited period and observed time distinct. A single close can include two policies. Do not turn a spouse into a second appointment or use a household's last saved form number.

Use a permanent sale ID, insured component, carrier, writing agent, application reference and policy reference when available. Prefer a verified crosswalk. If multiple people share an application, require explicit evidence at the insured and policy level. Without it, show **Confirm match** once, then remember an audited choice. A match by name, amount, phone or date alone is insufficient. A verified ICM total may contain unmatched movements. Keep those in the total and show an unallocated amount. Never create a new sale to force a match.

### Capturing the AWS policy number

**George’s December 24 clarification.** After transmission and upload, open Impact → AWS → Agent → View Application. Sort by **Submitted Date**, then read **Policy Number (Pol#)** on the policy row. The observed default was SGA Approval Date. Preserve leading zeros. Keep the application reference separate. The date locates candidates and supplies no unique link.

**Dispatch check · main 1eadf74.** The [sale form and record](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/rules/results.ts) have no dedicated policy or application number. Spouse records reuse the contact and sale time. The [questionnaire default](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/forms/fill.ts) already matches the mailbox George confirmed. The [existing dialog](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/app/ui/questionnaires.tsx) can restore a prior recipient and CC by agent and a prior policy by contact. Never use those browser defaults as evidence of the current policy or destination.

**Proposed first link.** Keep Sold fast. Create one permanent sale ID and a separate stable ID for each insured component. Use the AWS read to prefill candidates inside Production. When no trusted reference connects the two records, show the agent the policy, writer, insured and submission date together for a single confirmation without retyping. Reuse the verified association for subsequent reads. Test two spouses sharing one contact and timestamp, an old saved policy and a different previous recipient. The preview must leave local preferences untouched and never mount the real questionnaire dialog.

**Proposed matching.** Use the authorized carrier and writer scope. Reuse an existing verified policy link or an explicit source mapping to exactly one sale and insured component. Validate the parent sale, writer and insured, including on joint applications. If Dispatch has no shared identifier on first import, offer one confirmation and remember its source, actor and date. Leave absent or conflicting records pending for the next read or review. Reordering rows must never alter an assignment. Do not guess a questionnaire application number from Pol#.

## The agent's queue

**George’s December 24 decision.** Production owns one action queue for AWS sales notes and MODs. Today shows a notification linking to that queue. Do not create Today tasks automatically. A compact Home summary is proposed. Keep any summary private to the agent and derive both links from the same queue.

### Proposed handling when a MOD stays listed

George regularly sees handled items remain in Mobile → Conservation and MODs. This is an observation with possible exceptions. Neither persistence nor disappearance proves an outcome. Retain the source status and last observation alongside the agent’s response and the carrier’s decision.

| Evidence for this item | Production | Today |
|---|---|---|
| New, actionable requirement assigned to this agent | Needs action, with Complete By if available | Count once |
| Agent records handling or a response receipt | Waiting for confirmation. Show who responded, when and what remains due. Preserve the deadline and any follow-up date. | Remove the completed agent step from the action count. Keep a separate deadline warning while confirmation is pending. |
| Same row seen again, row missing, order changed or refresh incomplete | Preserve prior state. Show stale coverage or conflicting evidence separately. | No duplicate, closure or reopening based on visibility |
| Explicit resolution of this requirement | Remove from active work and retain history, even if Impact keeps it listed | No action |
| Verified later denial, request for correction or newly assigned work | Reopen only the affected requirement or add a distinct new item. Show what changed. | Count the current action once |

Use a stable source item ID within the authorized account, writer, policy and source. Keep revisions and their effective times. Process the same revision once, reject stale replays and verify ambiguous identity or conflicting evidence before changing state. A policy may have several MODs. Handle each independently. A draft, a local checkmark and carrier confirmation are separate facts. ICM alone changes posted ALP.

**Acceptance examples.** Two same-day rows arrive in reverse order. A known exact link still wins. An unlinked sale stays pending. Respond to one of two MODs, reread the list, remove the row and restore it. The other MOD stays active. Clear the first explicitly, then replay an older assigned row. Only a genuinely newer correction request brings that work back. Repeating that correction adds no extra count. Test with an approaching deadline, a paused source and a netted policy. Check that Today and the optional Home link open the same filtered list without creating tasks.

### Independent check of the preview · December 24

At [1814277](https://github.com/ghuntailife-commits/trucker/commit/18142777f3e90fa81a2864796d5f7bc20e69c7e8), the queue expects its input to have been reconciled already. Eight synthetic probes used one credited deal in src/production/deals.ts. The prototype has no live importer. These are input cases for the integration boundary.

| Input for one policy | Observed queue | Required behavior |
|---|---|---|
| One M1, then the same M1 supplied twice with a later observation time | One entry, then two | Keep one item. Re-reading the list must not create another action. |
| Two distinct items M1 and M2, then M1 cleared | Both, then M2 only | Preserve this behavior. |
| M1 missing from the list, or response prepared only | M1 in either case | Preserve this behavior. Add separate evidence for actual handling and move that step to Waiting. |
| Explicitly cleared M1 still listed, then the cleared and earlier open versions supplied together | Empty, then M1 appears again | Keep M1 closed until a verified newer requirement exists. Never use list order or latest observation alone. |

The credited amount stayed constant in all eight probes. Add the policy number alongside the current application number. Keep a dated agent response distinct from the existing response-prepared timestamp. If the source lacks an item ID or reliable ordering, flag the ambiguity for review, retaining the last verified outcome.

### Agent steps

Every row should answer what changed, who owns it, when it is due, what to do and what evidence will close it. Keep financial credit and requirements independent. Prioritize overdue and due-today items. Group by deal and show separate actions with their own IDs. Count actions and affected policies separately.

| Situation | What the agent does today | Proposed Dispatch behavior | Evidence needed |
|---|---|---|---|
| Sold and uploaded | Check Impact → AWS → Agent → View Application using Submitted Date. | Show **Submitted in Dispatch** and the meeting date immediately. Add an Impact confirmation when the correct detail arrives. | Source row, writer and insured match. Preserve the actual timestamp if available. |
| Good to go | Read the sales note, which can appear the following day. | Recognize a clear underwriter GTG or Good to go for that item. Ignore quoted, negated or conditional text and check for other open requests. | Explicit current instruction and its author. No universal next-day guarantee. |
| Sales note asks a question | Answer in the same AWS thread. Normally choose General Notes, then Save and Close. | Show the question, point to the matching thread and prepare a response for review. Retain the receipt as a separate event. | Response recorded, then clearance or verified progression. An agent's own GTG is insufficient. |
| Questionnaire requested | Confirm the correct application, insured and current form, complete through the approved process, send to the verified agency eApps mailbox, then note in the same sales-note thread that the questionnaire was emailed. | Give separate steps for form review, confirmed delivery action and thread update. George confirmed the agency mailbox on December 24. Use the exact spelling in his private walkthrough. Keep the preview read-only and prevent recipient carryover. Only state it was sent when there is evidence. | A draft, sent email, AWS update and underwriter acceptance are different facts. Hold conflicting or incomplete requests. No medical data, signatures or live forms in preview. |
| Sales note no longer appears | Check View Application again using SGA Approval Date. | Trigger verification. Show SGA approval when confirmed, even if the exact note clearance time is unknown. | A missing row or a checked box cannot supply clearance, approval or its date. Preserve unresolved discrepancies for review. |
| SGA approved | Monitor ICM Weekly Submit, then Weekly Advance Details. | Show approved, uploaded, held, released and credited separately. A credit check continues even while another item is open. | The ICM report must actually cover the approval and intended run. A stale report leaves posting unverified. |
| Failed draft or Bad ACH | Check the current issue, restrictions, eligibility and competing later events. Where appropriate, call to confirm client readiness and permitted timing. Document the outcome in the MOD or notify Policy Issue through the approved route. | Separate first NSF, repeat return, withdrawal and other banking reasons. Read full instructions before proposing a call or a redraft. Keep bank data out. | Never initiate a debit. The code alone cannot establish redraft authority or a financial deduction. Verify monetary impact in ICM. |
| Rated offer · COD | Confirm the actual amount due, terms and client acceptance. Open Impact → ARC → Policy Issue → Submission of Delivery Requirements. Use C.O.D. Only if that is exactly what is requested. | Show the call checklist and the exact route. The agent completes the authorized submission and copies the generated confirmation into that MOD's notes. | ARC confirmation and MOD note are separate steps. Wait for the carrier outcome. Keep offered, accepted and posted values separate. |
| Signed amendment or combined request | Confirm required documents. Choose Signed Amendment Only or C.O.D. AND Signed Amendment as applicable. | Keep amendment and payment requirements visible separately. Distinguish L-86 from an optional RT-99 route. Check current eligibility before offering any alternative. | Never infer from a rating that COD alone is enough. Use current instructions, signature and attachment requirements and explicit outcome. |
| Later change or closure | Follow the current item plus ICM. | Preserve original premium, coverage and sale date. Show proposed versus confirmed contract changes, revised credit, cancellations, reversals and subsequent reopens as dated events. | Impact or the carrier record supports policy terms and action state. ICM controls financial production. An inbox state alone cannot confirm coverage in force. |

George's normal route for an underwriter question is the AWS sales-note thread. A questionnaire can require both email and that thread update. Avoid making a standalone underwriter email the default for every note. Until separately approved, actions are private review steps only. The Production notification opens the same queue on every visit.

## What the live controls establish

Impact is **one app**. AWS, Reports, Mobile and ARC are sections. Model a single Impact connection, with separate last successful reads, coverage dates and errors for each dataset. Only an actual sign-in prompt justifies a reconnect warning. A report or access problem in one section need not invalidate another section.

- In Mobile → Conservation and MODs, compare the Me scope and assignment filters. The list can still show the prior result after a filter changes. Verify the rendered content and pagination. Track each exact work item and its status separately from the policy. Submitted here describes a MOD response.
- Read both Requirements and Pending Requirements. A blank original field can coexist with a pending signed amendment. Business Letter Code can also be empty. Retain the source field for each code. Text in training or history may mention other actions. Neither is sufficient to determine the current requirement.
- Keep Complete By and any printed NTO date distinct. Flag a discrepancy or missing date. An item can have a response in Notes/Call History and still appear under Assigned/Denied. Completed can show an empty Resolution Type or a label containing Submitted. Record the observed status and verify disposition separately. Preserve a denied or reopened item.
- ARC's [delivery form](https://arc.impact.ailife.com/views/pi_draftcod2) has three choices. Check recode explicitly. A recode has an authorization or attachment condition. The COD path asks for policy and insured, number called, date and time, person reached and relationship, amount due, caller and agent details, agency, jurisdiction, submitter and copy recipient. The billing change from direct to bank draft requires a signed authorization. Leave banking and signatures in the approved carrier channel. ARC lists redraft for pending applications and reopen separately.
- Dispatch already has [questionnaire templates](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/forms/questionnaires.ts). Spotter can explain a case using the current request and a dated, applicable guide. Show **What it means**, **What to do**, **Where to respond**, **What confirms completion**, and **Source**. If the code, letter, recipient, policy or procedure is ambiguous, say exactly what needs verification. Never infer clearance, a financial movement or a carrier decision from a model response.

## Two charts, two questions

1. **What happened to the deals I submitted?** Group by meeting and signing date for this team. Show original Dispatch submitted ALP, the portion matched to Impact, and matched ICM gross and net for those same insured components through a stated cutoff. Make the unmatched, held, adjusted and still-pending amounts selectable. Label each denominator. Do not call a pending difference lost business. Give legacy entries without proof a separate verification state.
2. **What posted this ICM month?** Select the credited month, writer, personal scope and line of business. Start from signed credits, show earlier holds released once, returns or other signed adjustments, gross, signed Lost Business and net. Reconcile against the correct MTD snapshot. List the movements explaining a change. Use integer cents, currency precision, stable transaction keys or complete revision replacement. Never sum repeated snapshots. Show unexplained variance explicitly.

An earlier hold release can belong in the second view only. Dispatch's January 2027 began December 21. ICM can still label the report December. Do not combine those periods to compute a gap. Submitted-to-net yield, posted net/gross and official WGB quality require distinct labels.

Training checked December 24 · [Weekly Submit pp. 1–3](https://drive.google.com/file/d/1x0fswx2SMveFgjGTHbKvkrfLsK5_marG/view), [Advance Detail pp. 2–6](https://drive.google.com/file/d/1l6aFVsYupdaKknysgcm1ZF-HF4VZ0SxG/view), [Advance Summary pp. 1–7](https://drive.google.com/file/d/1pAf-dYdoZv6WobbVKsu0GePWxMBlsRbA/view). Use the Writing Agent ID, policy, personal indicator, section and run. The payee can differ. A scheduled hold date cannot establish a posting. Older examples cannot establish today's NSF policy.

## Phone reconnect · proposed only

Design for code entry directly on the provider page. A one-tap push has not been verified. The proposed path requires an approved service that can resume the same authorized session. A new browser login on a phone might leave the original job paused.

1. Pause only the affected connection. Display its last verified coverage and one neutral reconnect notice without personal information. Keep the other source working. Do not send repeated challenges.
2. The authenticated agent opens the original provider session via a supported secure handoff. They complete the provider's sign-in and code step there. No code field in Dispatch, forwarding, code storage, password capture or transferring browser state.
3. Confirm a fresh protected page, matching agent and scope, then correct report and period. Resume missed intervals from the last accepted revision, including late corrections and open actions. Ignore duplicates. On an expired prompt, wrong scope or incomplete report, keep the last verified data and original dates. Test expired handoffs and disconnected phone browsers.
4. Confirm feasibility with a separate authorized one-agent trial. If the provider cannot resume the original session, use an approved report delivery or a user-assisted import. Current observation only checks protected navigation.

## Independent review · [#75 at 1814277](https://github.com/ghuntailife-commits/trucker/commit/18142777f3e90fa81a2864796d5f7bc20e69c7e8) · HOLD

The draft has a useful action list, case history, per-item responses, a send guard and a separate amount display. These findings are from source review and isolated fictional probes. The feature has no live reader. Independent rendered review is still outstanding.

| Area | Reproduction and required correction |
|---|---|
| Questionnaire isolation | productionDesk.tsx 147–150 mounts the real QuestionnaireDialog. questionnaires.tsx loads signature settings, permits medical input, signature setup and real PDF preview/download despite guarding Send. Use a separate fictional checklist that mounts none of those hooks. Lock confirmed identity and forms. Keep existing non-preview callers unchanged. |
| Wrong application | In deals.ts reviewAll, nest a request under deal A with the application and insured of deal B. The review succeeds for B, while the drawer uses A. Require a match to the current parent, its exact open note, insured and writer both when offering review and at completion. Hold ambiguous language. The phrase “joint application” incorrectly selects the back form. |
| Reporting periods | sample.ts derives credit periods from Dispatch cutoffs. productionDesk.tsx adds every period in Posted credit. As of December 24, the fixture mixes $2,076 in November and $1,104 in December into $3,180 without a time range. Supply the ICM period independently and scope the total explicitly. |
| Replay and status | In deals.ts, a fictional $1,200 credit with an open MOD followed by a −$1,200 reversal totals $0 but still says Netted. Replaying the same reversal yields −$1,200. Deduplicate by source identity and revision, distinguish original posting from current credit and keep the MOD open. Store posting and observation dates separately. |
| Coverage and pending work | An OK check twelve days before approval still says awaiting ICM. An open MOD suppresses the ICM check. A queue-only check can open a drawer that says Nothing open. Require relevant coverage and show both actions consistently. A deal without evidence must be shown as unknown without an invented date. |
| Readability and controls | Group refresh labels under ICM and Impact. Preserve section freshness. Resolve the reported mobile Spotter overlap. Test keyboard navigation, stacked dialogs, date-only deadlines across daylight saving changes and day/night layouts at 100%, 67% and phone width. |

Next review needs the updated head, test results and accessible fictional screenshots. Before any real data pilot, verify an approved read path, minimal export schemas, account isolation, a stable application-to-policy match and reconciliation against complete reports.
