# Dispatch source directory and research procedure

Updated 2026-12-24 UTC · Coordinator **Dispatch - Project Development** · Results owner **Improve the Results page** · T-030 · [Results plan](RESULTS_MASTER_PLAN.md)

**George’s rule: ICM is authoritative for posted financial results and the quality figure reported for each program.** Dispatch records activity and what the agent wrote. Arias Life can be inaccurate. Never silently replace ICM figures with Arias data, estimates or training examples.

Read the [Impact field guide](IMPACT_FIELD_GUIDE.md) for verified screens, filters, scope, precision and ARC paths. Start a case investigation with the [policy lifecycle checklist](POLICY_LIFECYCLE.md).

## Where to look

| Question | Location and steps | Evidence and limits |
|---|---|---|
| What did we sell? | Dispatch → Results → Sales, then open the policy. Check period, agent, spouse, Standard/Trial, original ALP and no-prod history. | Existing operational record. Do not revive legacy Google Sheets. |
| Submitted or approved? | Impact → AWS → Agent → View Application. Compare Submitted Date and SGA Approval Date for the same window. Ignore Rejected Banks. | Verified. [Policy timeline](POLICY_LIFECYCLE.md). |
| Before SGA approval | AWS → Add/View Note → Notes → Note History. Review requests and clearance after submission. | George confirmed this is initial underwriting. SGA approval follows clearance, then upload to ICM. |
| After upload, including after net credit | Impact Mobile → Conservation and MODs → Inbox → policy detail → Complete By. | Monitor for banking and further underwriting issues independently of credit. |
| What did the company credit? | [ICM Sales Portal](https://ailprod.cloud.varicent.com/payeewebv2/PresenterReport/133) → Welcome → MTD Production. Choose week and agent, View. Read the labelled month, Personal or Agency, Life, A&H and Total. | Verified live. Both displayed months can change. Use the normal company login if needed. |
| Which cases explain it? | Welcome → Weekly Submit, Weekly Advance and Weekly Advance Details. For earlier weeks use the corresponding Archive. Check the selection and wait for the report body to refresh. | Verified live. Compare submit, production and run dates. [Reconciliation](ICM_PRODUCTION_RULES.md) and [codes](ICM_TRANSACTION_CODES.md). |
| What score did WGB use? | Welcome → WGB Bonus → NTG / Retention Details. Capture type, percentage and quality adjustment rate separately. MTD Net ALP for WGB contains the benchmark. | Verified live, Weeks 51–52. This is Level 1 personal quality. Use the applicable report for leadership or advance evaluations. |
| Where is retention? | Welcome → Management Dashboard → 4 mo Ret, 13 mo Ret, 4 mo Ret +1 and +2. Check the hierarchy row. | Columns verified. Meaning of projections needs confirmation. A blank or placeholder does not establish a failing score. |
| Which months and policies count? | [Impact](https://impact.ailife.com/home) → Reports → AP&P. Select agent, level and month-end. Look for gross, net, 12-month totals and the evaluated submit months. Inventory other report names as verified. | Verified AP&P and Agent Retention. Inspect every level, period and page. Export PDF visible, import untested. For policy detail, ARC’s Improving Quality guide describes a four-month retention extract from Production Adjustments. Check availability before requesting. |
| Which leads, ranking or notices? | [Arias Life notifications](https://agents.ariaslife.com/utilities?section=notifications). Check the notice date, covered production month, distribution month, territory and applicability. Look for the actual allocation list. | Location supplied by George. Use as a lead to follow and as secondary evidence. Confirm actual assignments with the lead team. Never let notification amounts override ICM. |
| COD, RT-99, reopen or reinstatement? | ARC → Policy Issue → Submission of Delivery Requirements or Reopen Request. ARC → POS → reinstatement references. | [Delivery and conservation](POLICY_LIFECYCLE.md). Verify current form and case eligibility before using. |
| What does a rule mean? | ARC (Agent Resource Center) → search current program title, effective date and superseding bulletins. See [compensation](RETENTION_AND_COMPENSATION.md) and [eligibility](POS_QUALIFICATION_RULES.md). | ARC is the underlying reference library. Verified Impact → Agent Resource Cntr → Agency, Policy Issue, Underwriting and POS. For a conflict, keep the posted number and separately flag the rule discrepancy. |
| How to find a prior explanation? | Dispatch → Spotter. Search by exact document name. [ARCbot summary](https://docs.google.com/document/d/1sSFIR3MnAGrIAWSUO7PqXqjO92v2KQEx/edit) and [READING ICM](https://drive.google.com/drive/folders/1CVGdh3puahbQHGbrdD0VhGqkjQoDJ6--) are reference aids. | Prior research searched Spotter’s indexed ARCbot, training and agency materials. Recheck the source page and effective date before coding. Legacy guides may describe older rules. |

## How to resume and preserve findings

1. Read CURRENT_WORK.md, TASKS.md, this directory and the relevant topic. Use the latest head of docs/dispatch-shared-context. Check [open decisions](RESULTS_OPEN_DECISIONS.md) before asking George again.
2. Record source title, exact menu path, section, revision or effective date, observation date, agent level, period definition and what was verified. Separate owner guidance, live observations, written policy, historical training, proposals and unresolved questions.
3. Compare like periods and levels. If two sources disagree, preserve both interpretations, note the authority for the specific question and how to settle it. Never average discrepancies. Keep historical rules dated and mark replacements.
4. Update the topic and directory, task next action and handoff in the same docs-only change. Log the change, verify links and reread at the committed revision. Retain other contributors’ edits. A new chat must have repository access and actually load the handoff.
5. Keep credentials, SSO URLs with query parameters, cookies, raw statements, identifiers, personal amounts, private screenshots and client records outside GitHub. Use synthetic examples. Research is separate from permission to build, connect accounts, run paid services, send messages or release.
