# Production integration proposal

T-030 · December 23, 2026 Central · [Master plan](RESULTS_MASTER_PLAN.md) · [Source directory](SOURCE_DIRECTORY.md) · [Open decisions](RESULTS_OPEN_DECISIONS.md)

George approved a permanent Production page and prefers the fewest possible manual steps. The integration itself is proposed. No development, permissions, persistent connections or deployment are authorized by this document.

[Phase 1 evidence](PRODUCTION_DISCOVERY.md) records the portal checks, stale-week reproduction, extension comparison and server delivery options. Start with the ICM financial preview. [Computer-off processing](PRODUCTION_OFFLINE_PROOF.md) passed a fictional restart exercise. Actual unattended delivery remains unverified. The [private browser assessment](PRODUCTION_BROWSER_BRIDGE.md) maps existing sources, compares monthly infrastructure and proposes how to measure sign-in frequency.

## What an agent would do

1. Open **Production**. See the latest posted gross and net, when each source was checked, what changed and items needing attention. A phone can show the last verified data even when the computer is asleep.
2. Press **Sync production** in desktop Chrome. The assistant checks the signed-in sources that need a refresh, prompts only where a login is necessary and resumes each source separately. If a supported feed already supplied a report, skip the duplicate work.
3. On the first runs, check one compact change preview and confirm the batch. Mark how many records were read, matched, unchanged, held and ready. Inspect a change to see its source, report date and before/after values. Keep uncertain matches in review. Show “Saved” only after a server receipt.
4. After accuracy and access tests and George's separate approval, allow exact matches from validated sources to update automatically within the approved scope. Keep corrections with unexplained amounts, conflicting identity or incomplete coverage in review. An uneventful refresh should require no approval click once that mode is enabled.

**Proposed example** · “ICM updated through week 52 · 2 new postings · 1 reversal · 1 policy needs a match.” If AWS needs a login, give it a separate “Sign in to resume” action. Keep the last AWS date visible and let independent completed sources progress. A missing source cannot certify that all cases are clear.

## What exists today

Checked [main 1eadf74](https://github.com/ghuntailife-commits/trucker/tree/1eadf742d8f6fd0a8a23a78f4089e75013f934e1). The checked-in [Impact assistant](https://github.com/ghuntailife-commits/trucker/tree/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/tools/impact-import) manifest is 0.3.3. [T-021](TASKS.md) separately records an approved 0.3.4 ZIP and retry fixes. The Phase 1 comparison reproduced the approved bundle on the original inputs and verified the extension patch against 1eadf74. Retain the current policy code and index when porting the changes. Preserve the held-entry retry, POS matching and exclusions in the installed workflow.

- The current extension is user-started. It scans the Impact Mobile POS inbox, checks page shape and filters, pauses on lost sign-in and can resume in its open review tab. It uses temporary Dispatch access to fill exactly one empty POS preview. It has no scheduled reader or ICM permission. Never interpret a filled preview as a committed save.
- The POS path handles households and policies. Production needs multiple signed events per policy, cumulative reports, revisions, privacy and account checks. The POS import box and general contact store cannot provide those guarantees. Reuse the user experience and validated reading utilities. Keep the existing POS path independently testable.
- [SaleRecord](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/rules/results.ts) carries time, contact, amount, source, spouse marker and production-month overrides. It has no dedicated application number, policy number or permanent sale ID. Existing no-prod logic retains the prior amount. Preserve both the original sale and its current reporting treatment.

## How each source enters Dispatch

| Source | Capture and timing to test | Authority and validation |
|---|---|---|
| Dispatch | Read the original sale when written or corrected. Assign a stable sale ID and one ID per insured policy component. | Selling activity, close and original written ALP. Preserve attribution when contacts move. Never count a spouse as an extra presentation. |
| [AWS](IMPACT_FIELD_GUIDE.md) | Sort by Submitted Date and read the Policy Number (Pol#) per policy. Check SGA Approval Date separately. On sync, revisit open applications and a recent overlap interval for backdated changes. Check sales note status where available. | Submission, first underwriting step, export and approval milestones. Ignore Rejected Banks. No automatic production credit. |
| [Conservation and MODS](POLICY_LIFECYCLE.md) | Read the authorized work queue and explicit outcomes. Include already posted policies and assigned roles. Capture minimum action metadata, due date and a safe way back to the source. | A late issue can coexist with net credit. A persistent or missing row alone never changes an action. Production owns the queue. Today links to it without creating tasks. |
| [ICM](ICM_PRODUCTION_RULES.md) | Start with MTD Production and recheck both displayed months. Add Weekly Submit for holds and releases, Weekly Advance and Details for signed movements, and WGB for quality and bonus. Recheck revised reports and archives on demand. | ICM sets posted amounts for the selected writer, week, period and scope. Use Production Annualized Premium for movements. A cumulative total is a snapshot. Only matched detail can verify which sale posted. |
| Impact AP&P and Agent Retention | At each available monthly close or revised report, try a supported structured export first. PDF export was visible. Test extraction before relying on it. | Require printed date, level, line of business, precision and eligible cohort. Keep projections separate from the official quality applied to a program. |
| [Arias Life](ARIAS_FIELD_GUIDE.md) | Refresh the active and next allotments around changes and drops. Capture the source-month set, schedule, breakdowns, label, effective dates and assignment separately from the personal forecast. | Lead allocation and referral evidence. Preserve contradictory views. [First VIP](POS_QUALIFICATION_RULES.md) changes the direct leader's ranking only. No money is posted from Arias. |
| ARC and Spotter | Link the dated explanation and current form location when a code or action appears. Version rules when guidance changes. | Reference material. Use deterministic financial calculations. No automated form submission or AI access to private statements is needed. |

## Three ways to collect the data

**Supported scheduled delivery or API.** Check each provider for an authorized read-only feed, structured exports or narrowly scoped scheduled report delivery. Verify data terms, available fields, cadence and account scope before building. A server-side feed can run with Chrome closed after authorization. No such connection has been confirmed for these accounts. Exclude the Arias Monday digest from all calculations, fallback, alerts and freshness. No mailbox connection is needed.

**Signed-in Chrome assistant.** Keep as a user-assisted fallback when a PC is running. Add a separate Production action. Limit access to approved source origins and the expected report view. Confirm account, page, scope, filters, schema and pagination before accepting data. Extract only required fields locally. The original site handles sign-in and 2FA. Never forward portal credentials, cookies or authentication codes. Test each surface separately, including frames, viewers, navigation and session expiry. Use supported reports or exports if a page cannot be reliably read.

After permission and reliability testing, explore checking for new reports on Chrome startup, when a source is opened, or on a reasonable schedule in an active Chrome profile where permitted. Sleep, expired sign-in and revoked access can delay work. Resume on the next authorized opportunity. A desktop extension alone cannot guarantee unattended service.

**File or manual fallback.** Read an approved export locally where practical, validate control totals and show the same preview. Never treat an image-only or changed PDF layout as verified data. Keep the private manual MTD entry and individual “Showing in ICM” annotations available. Label entries by author and date. An entered total cannot allocate credit to cases.

## One link per sale, many updates

- Use the AWS policy number once visible. Reuse an exact, verified link to the sale and insured component or a trusted application-to-policy mapping. Keep the application reference separate. When the exact link is missing, offer a one-time confirmation. See [matching and item history](PRODUCTION_WORKFLOWS.md). For older sales without a key, suggest candidates from the same writer and period. No automatic linking by name, phone, date or amount alone.
- Keep carrier, authorized writing agent, application, insured component and policy identity distinct. Preserve leading zeros, joint applications, multiple policies per insured, manual outside sales, reissues and writer changes. A household match never proves that the same person wrote the policy. Do not use a POS policy being serviced as evidence of a new close.
- If no matching sale exists, retain the verified source item as unmatched. Count it in the authoritative aggregate when already included, without creating a new sale. Remember an approved match and allow an audited correction.
- Use the original source transaction identifier when available. Otherwise compare a complete report revision with its predecessor using signed line content and occurrence counts. Preserve identical legitimate lines. Hold ambiguous overlap across reports for review. Never collapse repeated transactions merely because their policy numbers match.

## Private, reliable delivery

1. The signed-in Dispatch app requests a short-lived sync run bound server-side to the authenticated account, permitted source, period and scope. Prefer a constrained extension-to-app handoff to that originating document. Verify the intended app origin, extension identity, run and account again before staging or saving. Expire the run on user or scope change. No database administrator credentials in Chrome.
2. Parse locally when feasible. Send structured allowlisted fields only. Exclude account numbers for payments, bank details, health information, free-text notes, full statements, session URLs and contact details that the import does not need. No raw reports in telemetry, shared screenshots or Git.
3. Stage isolated per-source batches. Verify row and page completeness, revision, currency, identity and period. Run server-side validation independently. Preview financial changes and unresolved differences. A signed change must never be counted twice because it appears in multiple reports. A lost response can be retried against the same run with no second credit.
4. Save accepted revisions atomically, with a durable receipt and a correction history. Preserve event date, credited month, observed time, source and parser version. Separate report snapshots, transaction lines, policy requirements, lead cycles and compensation. Report incomplete, stale and failed sources honestly. Do not advance a successful checkpoint on partial reads, failed saves or layout changes.
5. Keep private compensation in a separate agent-only access path protected by database and server checks. Exclude it from general contact data, team payloads, manager impersonation, shared exports, caches and logs. Use explicitly authorized aggregates for managers. Allow disconnect and review of stored history.

## First proof and review

The local fixture tests are a starting point. Request authorization before a read-only single-agent preview. Test two consecutive ICM weeks including a revised prior month, one AWS application and one later MOD. Prove the amounts reconcile to the cent and a repeat is a no-op. Deliberately break a page, include a duplicate and a valid repeated line, switch accounts, interrupt a session and replay a completed request. Demonstrate no cross-agent data and no duplicate credit. Where stable matching is absent, show the one-time choice.

Next validate a permitted representative report from each source before enabling any saves. Measure exact matches, unresolved records, missing pages, unexplained cents, run duration and required clicks. Add quality, leads and private earnings after these controls pass. Compare each source with its own report. A mismatch should disable automatic updates for that source while retaining the last verified data.

Use the [shared review process](WORKFLOW.md), including 100%, 67%, mobile, day and night screenshots with fictional data. Maintain distinct authorization for development, real-data pilots, recurring access and release.
