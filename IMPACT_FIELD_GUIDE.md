# Impact field guide · Results research

2026-12-24 UTC · T-030 · Read-only walkthrough · [Source directory](SOURCE_DIRECTORY.md) · [Results plan](RESULTS_MASTER_PLAN.md) · [Policy timeline](POLICY_LIFECYCLE.md)

Start at the [Impact launcher](https://impact.ailife.com/home) after normal authentication. George confirmed Impact is one app. The tiles lead to sections within it. Keep separate read times and reporting scopes for their datasets. Mobile and Desktop Production menus cover activity, checkouts, daily/weekly production and averages. For AP&P choose the main **Reports** tile. For submitted applications choose **AWS**. Inspect the current scope before relying on any value.

[Phase 1 observations](PRODUCTION_DISCOVERY.md) include the verified desktop and mobile menus. Mobile → Reports → Production Report (Daily/Weekly) offers Export to excel for activity and sales. AWS Agent Reports defaulted to the entire hierarchy. Always recheck scope. Agent Reports and Impact Reports are separate surfaces. AP&P and Agent Retention contain directly readable text as well as PDF controls. Wait for the refreshed body, date and level and check all pages. File parsing remains untested.

## Applications and first underwriting

1. [AWS → Agent → View Application](https://aws.impact.ailife.com/#/application) was the verified submission lookup. “Submitted Policies” is the owner's description. No separate screen with that exact title was confirmed.
2. Select Submitted Date for the application cohort. Repeat the identical date range by SGA Approval Date for the clearance cohort. The observed default was approval date. There is also a policy-number lookup. Record filter, actual start/end, location selection, hierarchy, view and observation time. The selected filter is not an individual timestamp. Preserve the source label for every date. Rows unique to one result can reflect normal timing.
3. George confirmed on December 24 that after upload, sorting by Submitted Date locates the Policy Number (Pol#) on the policy row. Keep it as text, including leading zeros. The date and sort order help locate rows. Neither establishes which sale or note belongs to a policy. Show Sales Summary has grouped headers and subtotals. Count only policy rows. Fields include primary insured, LOB, Pol#, ALP, AHP, CWA, Status, payment and location columns. Avoid payment details and ignore Rejected Banks and bank-screening indicators as production evidence. Observed raw states include 100 Standard SUB, Std SUB - MF Exported, Trial - MF Exported, Cancel - MF Exported, No Adv - MF Exported and No Prod - MF Exported. Preserve full labels. An AWS export marker is not sufficient to credit ICM production.
4. Show Sales Total → View batch summary breakdown is a hierarchy aggregate. Available headings include Life Count, ALP, policy count, AHP and CWA. The breakdown includes Std. Sub, Trial, Cancel, No Prod, No Adv, CTRL Bus, Decl. and telephone approval/rejection categories. The visible aggregate and detail counts differed. Verify filters, hierarchy and count definitions before using totals. Never create missing policies from an aggregate.
5. [AWS → Agent → Add/View Note](https://aws.impact.ailife.com/#/addviewnote) opens eApp Applications List. Scope includes the user and subordinates. One row per application with Agent, Description, Transmit Date and Notes. In Notes, distinguish Notes to underwriter, Sale reviewed, New Note and Note History. Close without saving for research. The list explicitly separates note access from status changes on eApp review. Neither a review checkbox nor missing note history proves clearance. Never copy full notes, forms or underwriting details to GitHub. An application-to-policy join remains unverified if no common identifier is displayed.
6. Agent → Agent Reports includes Agent Progress And Persistency Report, advance, ledger and payment reports. Date-range and hierarchy options and Combine Reports Into 1 PDF were visible. Prefer the narrowest permitted scope. Export and parsing were not tested.

## Month-end reports

[Reports → Agency Reports](https://rpt.impact.ailife.com/) → Agents → Me → Reports → AP&P → Reporting Dates. Set the date filter first if needed. Wait until the printed date, level and requested report have refreshed. Available filters included Past 6 Months, Past 1 Year, Past 3 Years and years. Export PDF was visible. Other selectors included 5% PVFC for Agents, Agent 13 Month Retention, Agent Advance Report, Agent Charge Summary Report, Agent Financial Analysis Report, Agent Ledger Report, Agent Payment Summary and Agent Retention. Only relevant quality reports were inspected.

- **Me can span levels.** The observed AP&P had Level 2 first and personal Level 1 second. Use AGENT-L, included numbers, report date, line of business and scope, never page order. HIRE DATE is a clue, not a confirmed code date. Do not import unrelated financing data.
- AP&P Production has current month, past 12 months, current YTD and first-six-month rows. Preserve Life and A&H separately. Capture GRS SUBMIT, declines, withdrawals, incompletes, not-takens, cancellations, NET SUBMIT and percentage. The personal current-month row aligned with the corresponding ICM month at whole-dollar display precision. The personal past-12-month row aligned with WGB at displayed precision. Do not reconstruct cents from AP&P.
- **Agent Retention** was a second, higher-precision check with monthly gross, loss categories, net, totals in cents and NET/GROSS in tenths of a percent. The reporting date was the first of the next month for the observed November cohort. Match printed coverage and level, not date strings alone. AP&P Life Monthly Retention NET/SUB is a separate column with a different basis from Production. Do not mix monthly retention submit/issue figures with gross/net production.
- The observed personal history fit entirely in the reported window. George confirmed that the score reflects all his history through that close. Use “Since coding · through [close]” when full coverage is established. Otherwise display the precise report window. Preserve original percentages, precision and scope. No universal lifetime rule inferred. Use ICM for the official applied WGB percentage. Never use a higher-precision reconstructed value to decide a borderline award.
- Life Monthly Retention contains SUBMIT, NET-ISS, NET/SUB, PAID4MO, 4MO-RATE. The Nov 2026 statement explicitly printed Dec 2025–May 2026 as its six-month retention cohort, PROJ+1 Jan–Jun and PROJ+2 Feb–Jul. Display projections with eligible ALP and months. A projected high percentage on a small base can be misleading. Empty base means no eligible business, not a failing score. Do not equate AP&P projections to another report without checking level and dates. Life persistency is separately labelled.
- Agent 13 Month Retention had no selectable date under Me and Past 6 Months. No current value verified. This does not establish absence for other dates or agents. The separate policy-level retention extract remains unverified.

## After upload and later follow-up

[Mobile → Conservation and MODs](https://mobile.impact.ailife.com/MOD/Index) → Inbox. Observed filters Me, Assigned/Denied, All and Both. Check scope, status and pagination. Search by Criteria offers agent, Status, Mod Type and Assignment (Both, Primary, Secondary). Search by Policy # accepts a specific identifier. Summary displays Associate, Current, Overdue and Total. Do not call all inbox items overdue, unique policies, underwriting issues or losses.

- On December 24 George reported that handled MODs often remain visible. Frequency and exceptions are unknown. Record the source observation separately. A recurring or missing row alone cannot establish a new request, a denial or a resolution. See [agent workflows](PRODUCTION_WORKFLOWS.md).
- Status choices: Assigned/Denied, Assigned, Submitted, Denied, Approved, Completed. Submitted here means a MOD workflow state. Preserve it independently of the submitted application and SGA decision.
- Types: MODS, Underwriting Bulletin, Withdraw, Returned Items, Lapse Notice, Bad ACH, APL, Other Letter, Renewals, Reinstatement, Miscellaneous Letters, Cancel, Client, Decline. Some are informational. Do not infer a financial impact from the type.
- Inbox shows Policy Holder, Policy#, Import Date, MGA Date, SGA Date, INC/NTO Date, Resolution Type and Comments. Open a policy item to inspect Policy Info, Type, Business Letter Code, Import Date, **Complete By**, Pending Comments, Pending Requirements, Training, Misc, Letter Date, Issue Date, Paid to Date, ALP, Notes/Call History, Attachments and Assigned To. Use Complete By if populated. Never substitute an inbox SGA Date for application approval, or a Paid to Date for a verified payment count.
- Use minimal structured action details only. One policy may have multiple independent issues. Keep open items visible after netting. A late issue alone cannot reverse ICM credit. Keep actual ICM returns, mobile Bad ACH items and ignored Impact Rejected Banks separate.

## ARC reference map

Impact → Agent Resource Cntr. Resource names and links were checked. The entire linked catalog was not re-read.

- [Agency](https://arc.impact.ailife.com/Views/Agency_home) → 2.1 Weekly Submit, 2.2 Advance Summary, 2.3 Advance Detail, 2.4 Management Dashboard, 3.1 WGB, IPNSF Change effective 9/1/23, Net to Gross vs Retention, Retention Questions & Answers and Prepaid Commission Advance Reduction Rates. English advance filename references 2025, Spanish 2024. Listing alone does not confirm applicability for 2026–27.
- [Policy Issue](https://arc.impact.ailife.com/Views/Pi_home) → New Sale Submissions, delivery requirements, reopen, pending redraft, NTO, advance help and 2026 End of Month Business Turn In Calendar. Confirm actual cutoffs before configuring periods.
- [Underwriting](https://arc.impact.ailife.com/Views/Uw_home) → Underwriting Application Status Tracker How-To (MK117.pdf), Field Underwriting Manual and requirement references.
- [POS](https://arc.impact.ailife.com/Views/Pos_home) → Conservation and Quality Service, Reopen or Reinstatement, Reinstatement Q&A, examples, bonus, checklist AG-2591 and Working POS Leads.

## Repeatable tests using fictional records

Equal counts can hide different applications. Compare two sets of three policies with only two common keys. Check one submission outside the filter with approval inside and the converse. Test multi-policy applications, hierarchy subtotals, multiple MODs on one netted policy, differing page order, late report refresh, empty cohort, precision differences and revisions. Use no client identifiers, real amounts or note contents in tests or shared files.

## December 24 · AWS questionnaire requests

George reports that requests for questionnaires almost always come through AWS sales notes. Require a specific matching request and an agent-confirmed application and form. Keep sales notes distinct from a Spotter suggestion. [Private review brief](PRODUCTION_ACCESS_STUDY.md) covers the existing dialog and eApp boundaries. George confirmed the agency eApps recipient on December 24. Use the private routing detail. Record delivery and the same-thread AWS update separately.

## December 24 · Agent workflow confirmation

[Agent workflows](PRODUCTION_WORKFLOWS.md) covers George's manual process, the personal MOD review and the blank ARC delivery form. Compare Requirements with Pending Requirements, pending comments, history, current status, owner, Complete By and NTO. A blank Business Letter Code does not make an item informational. Distinguish COD only, signed amendment only and the combined route. Never select solely from a training label or a code in old notes. Treat the response and the confirmed outcome as separate facts.

## December 24 · One completed MOD and ARC delivery

[MOD letters and delivery](PRODUCTION_DELIVERY.md) records the Print Letter control, attachment and history locations, the separate ARC RT99 Word link and the pending-application restriction. Print output and response confirmation remain unverified. Open ARC from Impact → Agent Resource Cntr when necessary. A COD receipt, an Impact note and carrier resolution are separate observations.

## December 24 · Separate underwriting and delivery checks

[ICM and AWS delivery pilot](PRODUCTION_SOURCE_PILOT.md) links AIL’s MK-117 guide. GlobeIQ → AIL → Data Exchange → Underwriting refreshes nightly. Same-day AWS notes still require AWS. Agency CAS → Reports → Standard Queries → Applications That Will NTO In Next 30 Days can identify COD, RT99 and signed amendment risks per the NTO guide. Current permissions, publication times and automatic delivery remain unverified.

## December 24 · CAS Helpdesk and current report controls

[GlobeIQ and CAS self-service check](PRODUCTION_SOURCE_PILOT.md#self-service-reporting-check) records the distinction between AIL’s office software documentation and the agent’s report menu. Impact → Agent Resource Cntr → CAS Helpdesk is a support site. For persistent MODs, the Policy Issue FAQ identifies CAS Requirements for unresolved items. Keep that evidence separate from the NTO risk list. Neither subscription nor direct CAS access has been verified.
