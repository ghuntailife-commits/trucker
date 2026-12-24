# Dispatch Results and Production · master plan V6

T-030 · Planning only · December 23, 2026 Central time · George retains release approval. [Source directory](SOURCE_DIRECTORY.md) · [Open decisions](RESULTS_OPEN_DECISIONS.md) · [Earlier design](reviews/RESULTS_ICM.md)

Claude leads implementation and UI in **Improve the Results page** when authorized. Codex contributes design ideas and independent review. Coordinator **Dispatch - Project Development**. George approved permanent Production alongside Results. The current page thread owns planning until the coordinator confirms a separate Production thread. Read [Production integration](PRODUCTION_INTEGRATION.md) for the automation proposal, existing Chrome workflow and proof sequence.

George confirmed the $25,000 personal history test is career cumulative. The $20,000 monthly Standard ALP figure is a strategic ranking target only. The documented referral requirements remain enforced. Include private estimated compensation for the individual agent, clearly separated from actual ICM payments.

**December 24 decision.** Production owns one action queue for AWS sales notes and MODs. Today shows a notification linking to that queue. Do not create Today tasks automatically. A compact Home summary is proposed. Use the [agent workflow](PRODUCTION_WORKFLOWS.md) for AWS policy matching and handling MODs that remain visible.

Track conditional delivery requirements, including COD and signed RT-99 where eligible, as actions with dates, source, response and confirmed outcomes. Use the [lifecycle](POLICY_LIFECYCLE.md) to distinguish a Policy Issue reopen from a POS reinstatement.

Read the [written-to-posted policy lifecycle](POLICY_LIFECYCLE.md) first. Submitted → AWS sales notes (initial underwriting review) → notes cleared → SGA approval → ICM upload → confirmed posting. Track gross and net from ICM. Banking or further underwriting can trigger MODS after upload, even a month after net credit. Keep open MODS visible independently of financial status. Allow “Netted · MOD open” in Sales and include it in the action queue. Ignore Impact Rejected Banks. Use ICM for actual postings.

## Approved structure · two destinations, one sale

| Destination | First question | Primary date and evidence | Default view |
|---|---|---|---|
| **Results** | How effectively am I turning activity into sales? | Dispatch activity, presentation and close dates, written or submitted date as labelled | Activity funnel, sales, original ALP, conversion, targets, source performance and trends. Preserve existing Results and Team workflows. |
| **Production** | What posted, what changed and what should I act on? | ICM credited period and report week, requirement due dates and individual qualification windows | Personal gross and net ALP, changes since last check, outstanding cases and the active and next lead cycles. Earnings are private. |

A single sale can have multiple insured policies. Retain the presentation, sale, and each policy as linked records. An adjustment affects the credited period, preserving the original result. Link both ways to the same case panel, carrying the agent, date basis and return position. Do not ask agents to enter the sale twice. Keep a compact posted summary on Results with its own month and verification date. A missing report shows “Check ICM.” Production has its own page, icon and direct navigation entry beside Results.

**Proposed navigation treatment.** Keep Results and Production one click apart in the expanded sidebar. Reuse the existing fold-to-icons mode and mobile drawer. Use a ledger icon for Production to distinguish it from the Results chart. Keep Overview, Policies, Quality and leads, and private Earnings inside Production. Use one small action count for items that need attention. Put sync state and settings on the page. Test grouping less-used administrative items in a keyboard-accessible menu only if the sidebar becomes crowded. Keep direct links and page search, never require hover and show the active destination while folded. Compare desktop and phone layouts before adopting any wider menu regrouping.

**Illustrative case.** An agent closes $1,200 of ALP on Monday. Results counts the close that day. Production first shows pending, then $1,200 gross and net when posted. A later MOD adds an action. A subsequent IPNS2 and a single signed reversal reduce the credited amounts once when confirmed. Keep the original presentation, sale and written ALP. An open item alone never reverses credit.

## Production workspace

1. **Overview.** Use a quiet “as of” line for the ICM week, month, agent scope and update source. Show posted gross and net with signed changes since the last same-period report. Open “What changed?” to list releases, returned premiums, revisions and losses, with any unexplained amount shown separately. Let agents switch from period changes to the original selling cohort. Never subtract unrelated months.
2. **Policies and actions.** One filterable ledger and shared case panel. Include pending sales notes, SGA approved awaiting ICM, held, posted, NOPRD, withdrawals, cancellations, failed drafts, open MODS, delivery requirements and confirmed resolution. A single policy may show “Netted · MOD open.” Sort by due date and expose the next action and source. Keep original and revised amounts. Count actions and unique affected policies separately. See [lifecycle](POLICY_LIFECYCLE.md) and [code explanations](ICM_TRANSACTION_CODES.md).
3. **Quality and leads.** Display reported NTG or retention with source, level, evaluation date, basis, applicable rule and margin. Show a small month strip with the qualifying month, receiving month and status for each offer. Open one month to see ranking, actual or projected category, career test, quality, validated referrals, recovery options, VIP credits, actual allocation and drops. Keep expected ALP for bonus requests in its own progress line. [Lead rules](POS_QUALIFICATION_RULES.md) · [Arias walkthrough](ARIAS_FIELD_GUIDE.md).
4. **Earnings.** Personal access only, enforced on the server and in exports. Show private estimates, assumptions, date and confidence separately from actual advances, chargebacks, WGB benchmark and payments. Use “Needs verification” when rates or inputs are missing. No compensation in team responses, shared screenshots or activity feeds. See [compensation](RETENTION_AND_COMPENSATION.md).

## Active lead cycle and next forecast

Show the current allotment even when its label is next calendar month. January 2027 started December 21, 2026 and uses October and November 2026 combined. George confirmed this is a one-time exception specific to January 2027. George already has POS. Show “Active · POS received” for that confirmed case. Use separate labels for eligibility, allocation and delivery. Show February as projected until assigned.

An expandable **How was this calculated?** line should show each qualifying month, personal gross for the cycle, first-time VIP ranking credit and final personal allotment ALP. Select a month to inspect the source. Select VIP credit to inspect the qualifying direct relationship, first achievement and evidence. Restrict this detail to authorized users. Preserve the displayed result if it already includes VIPs. Use the 2026 $5,000 credit for the observed cycle. George confirmed a fixed $6,000 allotment addition for a directly coded associate's first qualifying VIP in 2027. A $9,000 net first VIP adds $6,000 to that leader's personal allotment ranking. Preserve the separate $6,000 net qualification test and the direct relationship at achievement. [Cycle and VIP rules](POS_QUALIFICATION_RULES.md).

## Using Arias evidence

- Use the assigned Allotment row to report the portal’s decision. Keep projected group, actual assignment, lead type preferences and received mix separate. Allow a projected full allotment while the assignment table is empty. Never infer lead entitlement from a subset of the team.
- Distinguish direct credited referrals, VIP referral credit, the source-month group target and any two-month make-up. Compare the dashboard and row with their own windows. A full decision can coexist with conflicting counts. Surface a dated explanation and a lead-team check. A shortfall changes quantity, independently of early or bonus requests.
- Keep personal ICM credit, monthly ranking input, VIP additions, projected approved ALP, Standard ALP strategy and expected ALP on drops separate. Published quality thresholds are inclusive. Month 13 and exact score source need verification. Dashboard placeholder zeros must never override a measured value.
- When opening the lead strip, show the actual drop calendar. Category amounts are mixed. A January drop can occur in December. Distinguish a drop number from a day of the month. Record closed requests and actual sent status. No requests, eligibility enforcement or changes to other systems.

## Using the [Impact field guide](IMPACT_FIELD_GUIDE.md)

- Show official WGB NTG, its evaluation close and scope. For a first-year agent whose entire history fits, show “Since coding” through the close. Preserve AP&P past 12 months and Agent Retention precision in details. Never substitute current-month yield.
- Separate “Submitted during” and “SGA approved during” filters in Sales. Show matched, submitted-only and approved-only records. A difference may reflect timing. Keep approval, export, financial credit and underwriting action separate.
- Offer separate filters for AWS sales notes and post-upload MODs within the shared Production queue. Retain handled items under Waiting until their outcome is known. Use Complete By, assigned role, pending requirement, status and source. Keep “Netted · MOD open” visible in both the ledger and action queue. Distinguish action count from unique policies and deduplicate exposure. An open item is not a confirmed loss.
- Include a source-check drawer with selected date basis, level, period, last verified time, matched count, unresolved differences and proposed updates. Offer direct authenticated entry points without secret URLs. Review the individual changes before saving. Test AP&P level order and coverage, two equal-sized AWS lists with different keys and a later MOD on credited business.

## Shared details and interactions

Keep confirmed figures, entered observations and estimates visibly distinct. Use text labels and dates alongside color. Carry selections across linked charts, lists, policy detail and back navigation.

1. Overview and Sales. Preserve primary written and submitted measures with explicit labels, goal progress, Standard/Trial, funnel, existing charts, presentations, Show Patterns, dialing and history. Add a quiet ICM line for gross, net, credited month and as-of date. Optional 66% submitted-to-net estimate stays secondary. Show both period labels when clocks differ.
2. Update ICM drawer or mobile sheet. Prioritize the assisted sync preview. Retain manual personal gross/net snapshots as a fallback. Allow separate, reversible case annotations for “Showing in ICM,” “Netted,” “Insufficient funds,” “Withdrawn” and “Canceled.” Identify who entered them and when. Verify posting effects from ICM. Support signed cents, zero versus missing, previous month corrections, change preview, confirmation, audit history and undo. Keep cumulative totals separate from transactions. [Accounting rules](ICM_PRODUCTION_RULES.md).
3. Sales side sheet. Stable policy-level matching, separate spouse policies, one presentation. Preserve original amount and close even if credited ALP is zero. Track policy status, production credit, payment concerns, compensation and quality independently. Show a dated event history, reason, credit, actions and [code explanations](ICM_TRANSACTION_CODES.md) linked to Spotter. An issue alone never modifies an official total.
4. Production health. Track original code date, working month, upcoming transition and four- and thirteen-month measures. Limit scenarios to known comparable periods. Allow both gross and net to change.
5. Lead activity. Show the active allocation, progress on sent drops and next forecast. An expanded explanation should state the qualifying period, referral target and recovery option. Make uncertain inputs visible before an agent acts.
6. Interactive trends. Navy submitted, teal gross, green net with selectable series, dated explanations and links to source sales. Quality trends with thresholds and transitions. At-risk queue with holds, NSF and requirements. Mutually exclusive loss breakdown. Compare yield, net per presentation, net per 100 dials, processing time and projected month-end by source when matching supports it.
7. Team. Server-enforced authorized tree, read-only drilldowns and explicit coverage counts. No missing values treated as zero. Separate personal and agency results. Optional manager review of coaching opportunities, with no assumptions about a client’s intent or automatic outreach.

## Phase 1 evidence and recommendation

Read [Production discovery](PRODUCTION_DISCOVERY.md). The portals were accessible in existing sessions. ICM MTD arithmetic passed 24 of 24 checks across two report weeks. Verify report completion after every selection. No standing financial feed is confirmed. Design a common intake for private authorized delivery and signed-in browser reads. Keep source dates visible when a computer is off. The Arias Monday email is excluded from imports, fallback and alerts. Preserve dated web lead assignments separately. [Computer-off processing](PRODUCTION_OFFLINE_PROOF.md) passed synthetic tests and still needs a supported upstream feed. Private processing and delivery permissions are separate from interactive availability.

## Build sequence when approved

1. Use the verified UI layouts, validate authorized file samples and evaluate supported delivery alongside a signed-in Chrome proof. Compare the two pages in the existing navigation.
2. Test a personal preview of ICM gross, net and their changes. Link AWS applications and MODS to the same case. Preserve the POS importer, including the separately recorded 0.3.4 fixes. Include file and manual fallbacks.
3. Validate private staging, one-time policy matching, reconciliation, change review, duplicate protection, receipts and correction history. Expand to AP&P, retention, leads and private earnings. Test role access before any real-data pilot.
4. Work toward automatic updates for proven, authorized sources with review only for exceptions. Use a supported scheduled feed where available. Chrome alone depends on a running, authorized profile. Keep the last successful timestamp per source and report partial updates explicitly. [Integration proposal](PRODUCTION_INTEGRATION.md).

## Review before release

Use fictional fixtures for all checks.

- Verify that a closed sale survives an NSF, a later withdrawal and a zero-impact loss row. Cover split policies, releases, NOPRD, revisions, negative amounts, a MOD after posting, reopening and reinstatement.
- Test two source months feeding an active December 21 drop. For example, $7,000 plus $6,000 plus two first-time VIPs at $5,000 yields $23,000 for ranking and $13,000 personal gross across the two source months. Reopening the same snapshot must not duplicate the VIP addition. Keep source-month ICM values unchanged. Also test a $9,000 net 2027 first VIP adding exactly $6,000, a repeat VIP adding zero ranking credit, indirect managers and a later January with no combined-month exception.
- Cover a projected month with no assigned rows, conflicting referral counts, trial conversion, matching Impact lead, half quantity with a bonus already earned, drop dates crossing calendar months, NTG 85, retention 76, unknown month 13 and quality window rollover.
- Check incomplete imports, duplicate uploads, revised earlier months, team scope and private earnings isolation including responses and exports.
- Provide before/after screenshots at 100%, 67% and mobile in light and dark, using fictional data. Identify any simulated zoom. Check long labels, keyboard controls, signed amounts, drilldowns, return state and touch targets. Codex independently reviews the result. George approves release separately.
