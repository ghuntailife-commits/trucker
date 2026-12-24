# ICM production reconciliation

[Source directory](SOURCE_DIRECTORY.md) · [Transaction codes](ICM_TRANSACTION_CODES.md) · [Plan](RESULTS_MASTER_PLAN.md) · Research snapshot 2026-12-24 UTC

For pre-approval and post-credit evidence use the [policy lifecycle](POLICY_LIFECYCLE.md). Impact Rejected Banks has no bearing on credit. A later MOD opens a follow-up without altering ICM balances.

## Phase 1 report freshness check

[Two-week test and portal controls](PRODUCTION_DISCOVERY.md). A week selection changed while the previous amounts were still on screen. They briefly persisted even after pressing View. Validate completed rendering against the requested report, agent, week and displayed months. Two successive reports can legitimately be identical. If the served period is uncertain, hold the read. The two tested weeks balanced for both months in all three scopes. An arithmetic pass cannot establish the date or any individual policy credit.

Monthly Reports → Actual VIPs contains agent IDs, month, gross ALP and hierarchy. Monthly Reports → Direct Manager VIP Bonus Report → Bonus Details contains Number times VIP, VIP Name, Manager Name and Bonus Associate Date. Confirm identity and period before connecting these observations. Use the count as evidence to check first-time status. Never copy bonus payments into lead calculations.

## Repeatable read-only check

1. Start with ICM MTD Production. Choose the authorized agent and report week. Verify the refreshed month labels. Keep Personal, Agency and 1st 6 Months separate. Life and A&H feed Total. Do not add Total again. Do not treat an arbitrary Dispatch team subset as ICM Agency.
2. Record report week, as-of/run date, credited month, scope, line of business and exact signed cents. Keep separate revisions even when the earlier month changes. Compare both displayed months with the prior snapshot. Never add successive MTD totals.
3. Weekly Submit identifies Immediate Release, Business in Hold Queue and Released from Hold Queue. Capture submit date separately from production date. A held application is pending. A release must link to the original submission.
4. Weekly Advance shows upload, production and money in separate columns. Reconcile gross from credited Submit plus signed adjustments, Returned Initial Premium, Decline Counter Offer and any other posted production lines. Add signed Lost Business production to gross for net. Keep cash advances, weekly ledger and deferred chargebacks separate.
5. Weekly Advance Details explains each change. Match writing agent, personal-production indicator, policy, section, transaction type, run date and trailer. Use Production Annualized Premium for the production effect. Annualized Premium alone may be nonzero while the actual effect is zero. Compare same-scope detail sums to the summary. Isolate missing or ambiguous matches.
6. Check WGB independently. A current period with equal gross and net can still have an official NTG below 100%. Never infer the WGB benchmark or quality from current-month totals.
7. Compare AP&P for its applicable month-end and level. A timing difference is a reconciliation item. If Arias differs, preserve ICM and flag the difference for review.

## Worked example with fictional amounts

A $900 initial premium case already credited has a second failed draft. Returned Initial Premium contains a −$900 production adjustment and a replacement line with $0 credited. Lost Business also shows a $900 annualized loss with $0 credited impact. Net change from these rows is −$900 once. If the case was already NOPRD and every credited line is zero, impact is zero.

## Boundaries

Dispatch uses src/rules/prodMonth.ts and sale-level overrides. Its configured January 2027 starts December 21, 2026. ICM Week 52 labelled Dec 24 still displayed December and November. Keep the clocks independent. Never calculate a gap across dissimilar periods. Compare matched policy net to the same ICM month and scope. Preserve unexplained differences without guessing. The personal monthly ratio, submitted-to-net yield and official evaluation are separate. A zero denominator yields unavailable.

Evidence: live ICM MTD, Weekly Submit, Weekly Advance and archives, Weekly Advance Details, WGB and Management Dashboard. ARCbot sources include 2.1 Weekly Submit Report, 2.2 Advance Summary Report, 2.3 Advance Detail Report Revised 2023.07.27 and IPNSF Changes 2023.08.29.

## Upstream checks · [Impact field guide](IMPACT_FIELD_GUIDE.md)

AWS Std SUB - MF Exported is evidence of export status. Reconcile to ICM detail before recognizing credit. Reconcile AP&P at its own precision and scope, using the personal Production row for personal comparisons. Keep AWS batch totals, AP&P retention cohorts and ICM posted totals separate. No balancing entries for rounding or missing evidence.
