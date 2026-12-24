# Dispatch Results · master plan V4 · Impact and ICM

T-030 · Planning only · 2026-12-24 UTC · George retains release approval. [Source directory](SOURCE_DIRECTORY.md) · [Open decisions](RESULTS_OPEN_DECISIONS.md) · [Earlier design](reviews/RESULTS_ICM.md)

Claude leads implementation and UI in **Improve the Results page** when authorized. Codex contributes design ideas and independent review. Coordinator **Dispatch - Project Development**. The prior design placed Production inside Results. George raised the distinction between the two. Evaluate separate destinations with a shared ledger and deep links. Results covers activity, conversion and original sales. Production covers credit, casework, qualification and compensation. Keep one compact cross-linked summary in Results. Navigation is a recommendation pending George’s decision.

George confirmed the $25,000 personal history test is career cumulative. The $20,000 monthly Standard ALP figure is a strategic ranking target only. The documented referral requirements remain enforced. Include private estimated compensation for the individual agent, clearly separated from actual ICM payments. Automatic Today tasks for open AWS sales notes and MODS are undecided. Do not auto-create them.

Track conditional delivery requirements, including COD and signed letters, as actions with dates, source, response and confirmed outcomes in the [lifecycle](POLICY_LIFECYCLE.md).

Read the [written-to-posted policy lifecycle](POLICY_LIFECYCLE.md) first. Submitted → AWS sales notes (initial underwriting review) → notes cleared → SGA approval → ICM upload → confirmed posting. Track gross and net from ICM. Banking or further underwriting can trigger MODS after upload, even a month after net credit. Keep open MODS visible independently of financial status. Allow “Netted · MOD open” in Sales and include it in the action queue. Ignore Impact Rejected Banks. Use ICM for actual postings.

## Verified design changes · [Impact field guide](IMPACT_FIELD_GUIDE.md)

- Show official WGB NTG, its evaluation close and scope. For a first-year agent whose entire history fits, show “Since coding” through the close. Preserve AP&P past 12 months and Agent Retention precision in details. Never substitute current-month yield.
- Separate “Submitted during” and “SGA approved during” filters in Sales. Show matched, submitted-only and approved-only records. A difference may reflect timing. Keep approval, export, financial credit and underwriting action separate.
- Surface AWS sales notes pending and post-upload MODS in separate queues. Use Complete By, assigned role, pending requirement, status and source. Keep “Netted · MOD open” visible in both the ledger and action queue. Distinguish action count from unique policies and deduplicate exposure. An open item is not a confirmed loss.
- Include a source-check drawer with selected date basis, level, period, last verified time, matched count, unresolved differences and proposed updates. Offer direct authenticated entry points without secret URLs. Review the individual changes before saving. Test AP&P level order and coverage, two equal-sized AWS lists with different keys and a later MOD on credited business.

## Product goals

Answer what was written, what was credited, what is at risk, which qualifications are on track and which action matters next. Dispatch supplies sales and activity. ICM governs posted amounts and reported quality. Keep official figures, provisional calculations and planning assumptions visually distinct.

1. Overview and Sales. Preserve primary submitted ALP, goal progress, Standard/Trial, funnel, existing charts, presentations, Show Patterns, dialing and history. Add a quiet ICM line for gross, net, credited month and as-of date. Optional 66% submitted-to-net estimate stays secondary. Show both period labels when clocks differ.
2. Update ICM drawer or mobile sheet. Manual personal gross/net snapshots first. Support signed cents, zero versus missing, previous month corrections, change preview, confirmation, audit history and undo. Keep cumulative totals separate from transactions. [Accounting rules](ICM_PRODUCTION_RULES.md).
3. Sales side sheet. Stable policy-level matching, separate spouse policies, one presentation. Preserve original amount and close even if credited ALP is zero. Track policy status, production credit, payment concerns, compensation and quality independently. Show a dated event history, reason, credit, actions and [code explanations](ICM_TRANSACTION_CODES.md) linked to Spotter. An issue alone never modifies an official total.
4. Production Health. Show official metric, report scope, evaluation date, required threshold and margin in percentage points. Track original code date, working month, upcoming transition, four- and thirteen-month measures and relevant [compensation](RETENTION_AND_COMPENSATION.md). Offer scenario calculations only for known comparable periods. Account for both gross and net changing. Keep personal pay private.
5. [Upcoming leads](POS_QUALIFICATION_RULES.md). Show target distribution month and qualifying month, confirmed or provisional group, personal history check, referral progress and recovery actions. Do not infer entitlement from a partial agency roster.
6. Interactive trends. Navy submitted, teal gross, green net with selectable series, dated explanations and links to source sales. Quality trends with thresholds and transitions. At-risk queue with holds, NSF and requirements. Mutually exclusive loss breakdown. Compare yield, net per presentation, net per 100 dials, processing time and projected month-end by source when matching supports it.
7. Team. Server-enforced authorized tree, read-only drilldowns and explicit coverage counts. No missing values treated as zero. Separate personal and agency results. Optional manager review of coaching opportunities, with no assumptions about a client’s intent or automatic outreach.

## Build sequence when approved

Verify rules and representative reports → manual reconciliation and history → deterministic PDF/retention spreadsheet preview → Results and Sales redesign → qualification and optional bonus projections → evaluate permitted extension or API → manager and Coaching features. Earlier Impact Import Assistant is a possible starting point. No confirmed automated integration. Preserve normal authentication. Never store passwords or bypass 2FA. Require permission and data handling review before any automated access.

Test period boundaries, revised prior months, duplicate uploads, corrected reports, held releases, split policies, negative production, partial matches, first and second NSF, NOPRD changes, reopening, reinstatement, cohort rollover, tenure and permission boundaries. Use fictional fixtures. Provide before/after and interaction checks at 100%, simulated 67%, mobile, light and dark. Check actual text overlap. Preserve independent review and George's approval before release.
