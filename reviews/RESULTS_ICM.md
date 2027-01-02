# Results · ICM reconciliation design for Claude

See the [current plan](../RESULTS_MASTER_PLAN.md) and [policy lifecycle](../POLICY_LIFECYCLE.md) for subsequent research.

Read-only walkthrough, 2026-12-24 UTC. George lifted the Results/ICM pause. Design recommendation only. Release HOLD. No private values, sessions, screenshots of real accounts or policy identifiers in GitHub.

## What ICM showed

- MTD Production has a selected report week, two separately labelled months and separate Personal, Agency and 1st 6 Months rows. Each row has Life, A&H and Total gross and net. A later week revised a prior month's personal net with its gross unchanged. Keep the history. Do not sum the rows, add Total to components, or copy Agency into an arbitrary Dispatch team selection.
- Weekly Submit distinguishes Immediate Release, Business in Hold Queue and Released from Hold Queue. Submit date and production date can differ. Weekly Advance separates upload from credited Submit, signed adjustments, Returned Initial Premium and Decline Counter Offer before gross. Net includes the signed Lost Business total after gross. Withdraw, Decline, Decline Counter, Incomplete, Not Taken Out, Cancel, Lapse at First Exposure and Lapse are separate reasons. Keep commission, advances and chargebacks out of production math.
- Weekly Advance Details can show Annualized Premium with zero Production Annualized Premium. A bank issue alone does not prove a posted loss. Do not infer NOPRD from NSF or subtract a reversal twice. Weekly figures need not match Personal MTD. Use the actual labelled MTD row for that purpose.
- Dispatch prodMonth.ts starts January on Dec 21 while Week 52 (Dec 24) displays December and November. Preserve both clocks. Never use the selected week date to infer the credited month.

## Existing Results page

1. Results > Overview > PeriodReview and Sales goal area. Preserve Dispatch goal, Standard/Trial and funnel. Add one quiet ICM line with explicit month, Net, Gross, as-of week and Update ICM. If periods differ, label both and offer to view the matching month. No mismatched gap, net rate, or stale current-period zero. Keep the 66% planning assumption optional, clearly estimated and separate from actuals.
2. Update ICM opens a short drawer or mobile bottom sheet. Default Personal, report week, credited month, Gross Total and Net Total in exact signed cents. Preview prior snapshot and changes before saving. Dedupe repeat saves and retain corrections by owner, period, scope, report week and revision. Allow previous-month restatements. No automated access or stored login. Defer any bridge until an authorized export or API is verified.
3. Results > Sales > existing side sheet. Preserve sold amount, close, source, Standard/Trial and separate spouse records. Assign stable policy-level IDs. Track posting separately from problems. Pending, Held, Gross posted and Netted require distinct evidence. Record credited amount and period per policy. Add an NSF follow-up flag and separately dated confirmed reversal, NOPRD or loss reasons. Reuse reversible noProd only for confirmed no-production. Keep original submitted ALP recoverable. Never decrement a manually entered ICM total from a status click.
4. Reconcile Personal net against matched per-policy net in the same scope and month. Show unexplained amount, never guess the client. Tap to see pending, missing or revised entries. Missing data stays unknown. Keep team view read-only with authorized scope and coverage counts. Never treat a missing agent as $0. No client details in shared previews.
5. Test fictional held releases across periods, revisions after close, missing vs zero, negative adjustments, partial credit, duplicated saves, mixed spouse outcomes, NSF recovery, confirmed NOPRD and permissions. Review at 100%, simulated 67% and mobile in day/night before any release decision.
