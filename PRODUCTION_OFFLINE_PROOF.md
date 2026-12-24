# T-030 · Updating Production when the agent’s computer is off

December 24, 2026 Central · [Discovery](PRODUCTION_DISCOVERY.md) · [Integration design](PRODUCTION_INTEGRATION.md) · [Master plan](RESULTS_MASTER_PLAN.md) · Release HOLD

**Local processing passed. Live delivery remains unverified.** A server process can reconcile a report delivered to it while the agent's PC is off. No provider connection, real report parser, server job or active unattended login was established. This is an isolated experiment with fictional data. The software has not been installed in Dispatch. George retains approval.

See [Browser-free delivery checks](PRODUCTION_DELIVERY_CHANNELS.md) for the later read-only Drive comparison, precise Varicent question and private intake experiment. No automatic carrier delivery is established.

Read the [December 24 browser comparison](PRODUCTION_BROWSER_BRIDGE.md) for current data paths, pricing assumptions, sign-in checks and a private Dispatch API design.

**Owner decision.** Exclude Monday Arias production email from intake, fallback, comparison alerts and freshness. The supplied example uses different cutoffs for production and retention. A rounded number matching one week can be out of date after another week’s corrections. No inbox read, email forwarding, Google Sheets or notification preference change. Keep dated Arias web evidence for lead rules and assignment.

## What a server could refresh

The cadence below is proposed for testing and depends on permitted access, provider publication times and quota. Keep a separate source date, last attempt, last verified revision and next action for each channel. The UI should clearly distinguish a successful check from a newer report.

| Order | Data and timing to evaluate | Safe behavior |
| --- | --- | --- |
| 1 | ICM MTD Production after publication, including both displayed months. Recheck Weekly Advance Details, Submit and revisions during weekly processing. | Match account, writer, scope, report week, credited month and actual body. Validate totals and signed Production Annualized Premium in cents. Preserve unexplained gaps and prior versions. A summary cannot verify a specific sale. |
| 2 | [Impact and AWS](IMPACT_FIELD_GUIDE.md) Submitted Policies, application status and sales notes. Look for changes during business hours. | Keep submitted → sales notes review → SGA approval → ICM posting distinct. Require explicit evidence of clearance and dates. Ignore Rejected Banks. Never infer credit from an approval. |
| 3 | Impact Conservation, MODS and bulletins with due dates. Refresh independently of sale date. | A MOD may arrive after credit. Preserve it across outages and month boundaries until resolved. No automatic replies, policy issue submissions or Today tasks. |
| 4 | Impact AP&P and Agent Retention at publication and correction. ICM WGB and VIP reports on their own cycles. | Retain printed period, level, line, actuals and projections separately. First VIP credit follows the direct relationship and year rules in [lead qualification](POS_QUALIFICATION_RULES.md). Keep allocation credit separate from earnings. |
| 5 | [Arias web allotments](ARIAS_FIELD_GUIDE.md), lead rules and dated drops when updated. Impact POS inbox assignments separately. | Keep forecast, official assignment and delivery distinct. No lead checkout, status change or printing. Test the export schema before accepting it. |
| 6 | ARC, ARCBot and Spotter references when editions change. | Track source version and rule changes separately. Never place personal financial or policy reports in shared training storage. |
| Existing | Dispatch activities and recorded sales are already first-party data. | Keep Results as the activity view. Production separately shows credited amounts, dated reconciliation and actions. A stale source leaves previous values dated and visible. Earnings remain private. |

## Preferred delivery and recovery

1. **Get data with the least access.** Evaluate provider-managed scheduled delivery to a private location or a supported read-only API. Choose by coverage, published date, correction support, authentication and cost. A secure file delivered to the server can be processed without a desktop. No vendor feed is assumed. Ask for blank schemas first.
2. **Run one scheduler.** Dispatch already defines timed work in [Vercel](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/vercel.json). A bounded worker there is the first design to evaluate. [Supabase Cron](https://supabase.com/docs/guides/functions/schedule-functions) is an alternative. Use one authority for due checks to avoid duplicate jobs. Verify runtime, permissions, quotas, costs, retention and backups before enabling anything.
3. **Receive privately.** Authorize each delivery against a server-owned connection, scope, writer and expected reporting window. Use a restricted location, immutable revision and explicit completion signal. A [Supabase signed upload URL](https://supabase.com/docs/reference/javascript/file-buckets-createsigneduploadurl) lasts two hours. It requires an authorized sender that can obtain a new URL per drop. A fixed upload link cannot serve indefinitely. Never give out a storage admin key.
4. **Process reliably.** Put an opaque file reference in a [durable queue](https://supabase.com/docs/guides/queues/consuming-messages-with-edge-functions). Keep client data, raw documents and credentials out of messages and logs. Claim with a time limit. Validate all pages and fields, reconcile both totals and movements, save a private receipt and history, then acknowledge. Retry interruptions with a limit and backoff. Hold ambiguous records for restricted review. Apply an approved deletion schedule. Detect missing files even when no message arrives. Never infer a zero or resolution from absence.
5. **If delivery is unavailable**, evaluate a provider-permitted hosted browser for one read-only report. Test expiration, MFA, report changes, account isolation and cost before relying on it. Pause the affected source for sign-in when required. Never transfer personal cookies, passwords or one-time codes. A chat browser is interactive only. A workflow vendor can move a permitted report but cannot grant report access.
6. **Fallback.** A signed-in assistant or manual export can catch up on next use. The current extension covers POS only and needs Chrome. Mobile can display the server’s last verified information while a source is waiting. An agent-entered ICM total remains a dated annotation until verified.

## Local evidence and limits

The standalone package Dispatch-Offline-Sync-Proof.zip is in George’s private files. It contains fictional inputs and code only. It is separate from the shared documentation branch. In an extracted directory with Node.js 24, run `node --test worker.test.mjs inbox.test.mjs` then `node replay.mjs`. No installation or network required.

- **23/23 worker tests** covered independent source histories, report identity, owner and period mismatch, duplicate lines, signed returns, zero-credit withdrawals, late prior-month revisions, missing pages, stale data, interrupted saves, out-of-order work, unresolved MODS, dated AP&P, protected assignments and exclusion of the Monday email.
- **5/5 delivery tests** covered a partly staged file, a crash after save but before receipt, delayed delivery, a bad delivery alongside six working ones and a cross-agent mismatch on retry.
- **Five processes over four simulated dates.** A fictional $1,200 net sale has an open MOD. An incomplete report leaves $1,200 visible with the old date. A complete signed return reduces it to $0 once. A related withdrawal has zero production impact. The retry still shows $0 with two verified versions in history. On the final day the report is stale. The unresolved action remains visible during a sign-in interruption. The extracted package passed again with identical replay output.

This proves behavior for normalized, invented messages with a temporary SQLite database. The model assumes a trusted job, time, source identifiers, complete-page information and ordered revisions. It represents one nonfinancial observation per channel and period. Real adapters need multiple policies, multiple open actions, reassignment, cross-period identity and item-level resolution. Account separation in a fixture is no substitute for deployed authorization tests. The experiment exercised no real export, credential, cloud timer, provider connection or PC shutdown.

## Next gate for Claude and Codex

Ask the following only through an approved agency contact. These drafts have not been sent.

**ICM administration**

> Can our agency receive a read-only scheduled export, secure file transfer or supported API for personal MTD Production and Weekly Advance Details? We need the writer, scope, credited month, report week, run date, policy and transaction identifiers, signed production fields, and how corrections are identified. Can the feed cover the prior month too? Please share a blank schema, timing, access requirements, automation permissions, retention terms and cost. Can Weekly Submit, WGB and Actual VIPs be added separately?

**Impact administration**

> Which supported read-only delivery options exist for Submitted Policies, AWS sales note status and clearance dates, SGA approval dates, Conservation MODS and bulletins, AP&P, Agent Retention and POS assignments? We need stable application, policy and action identifiers, publication dates, revision rules and restricted per-agent scope. A blank schema and guidance on delivery, sign-in requirements, permitted hosted access and cost would help. No client records are needed.

If authorized, pilot one personal ICM report first in isolated preview. Verify a fresh publication with the desktop off, then a duplicate, late revision, partial delivery, stale report body, expired login and recovered access. Compare with independently read ICM figures for the same scope and period. Require an actual access-denial test for another agent and team view. Show a dated preview before any write or release. Move to Impact only after verifying its separate permissions. No provider contact, recurring access, service purchase, credentials, merge, deployment or settings changes were made.
