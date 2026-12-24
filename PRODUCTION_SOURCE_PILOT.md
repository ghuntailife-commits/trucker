# Getting ICM and AWS updates while the agent’s PC is off

T-030 · December 24, 2026 Central · Discovery only · Release HOLD · [Source directory](SOURCE_DIRECTORY.md) · [Delivery checks](PRODUCTION_DELIVERY_CHANNELS.md)

## First choice

Ask whether AIL already publishes personal ICM reports after each calculation and whether agency operations already receives an application and note change report. A supported, private delivery from those systems would let a server process updates without keeping an agent signed in. **Neither automatic feed is confirmed.** The existing [browser observation](PRODUCTION_ACCESS_STUDY.md) remains independent. No service, permission, login reset or outreach was initiated for this pilot.

| What needs to happen | Evidence available today | What still needs proof |
| --- | --- | --- |
| Record a transmitted application and find an early correction | [AWS](IMPACT_FIELD_GUIDE.md) View Application uses Submitted Date and Pol#. Add/View Note lists applications and note history. SGA Approval Date is a separate filter. | A supported event or change file, inclusion of cleared notes, an application-to-policy link, a stable note ID and true approval dates. A report that contains only sales totals cannot do this. |
| Check the case after the nightly refresh | [AIL MK-117, June 2025, pp. 2–3](https://arc.impact.ailife.com/userfiles/files/forms/UW/MK117.pdf) lists policy number, insured name, plan, submission date and underwriting status in [GlobeIQ](https://GlobeIQExternal.GlobeLifeInc.com/) → AIL → Data Exchange → Underwriting. The guide explicitly excludes same-day submissions. | The AIL sign-in page opened. No authenticated view, export control, scheduled delivery, exact refresh time or access rights were verified. The name “Data Exchange” alone proves no integration. |
| Flag missing delivery requirements early | AIL’s *Preventing “Not Taken Offers” (NTOs)* describes CAS → Reports → Standard Queries → **Applications That Will NTO In Next 30 Days**. It identifies CODs, RT99s and signed amendments as risks. | The guide documents an agency list and printing. Confirm current availability, permitted writer scope and whether an exception file or secure alert can be scheduled. The 30 days describe the risk window, not the update frequency. |
| Verify credited production and corrections | [Global ID in ICM, §1.1](https://arc.impact.ailife.com/userfiles/files/pdf/ICM/1.1%20Global%20ID%20in%20ICM.pdf) consolidates several writer numbers on one report. [AIL Home Office directory](https://arc.impact.ailife.com/userfiles/files/forms/Agency/Top%20Home%20Office%20Contacts.xlsx) assigns ICM Web Reports to ICM Questions. [Accounting guide](ICM_PRODUCTION_RULES.md) identifies controlling reports. | Publication after each calculation, revision order, report completion, authorized writer mapping, reporting windows and independent proof of receipt on a server. Print preview and daily viewing do not establish delivery. |

Treat an eApp acknowledgement, intake email, sales note, SGA decision, underwriting status, impending NTO and ICM posting as different evidence. Preserve source and last confirmed coverage for each. Handle one open item in Production and show its notification on Today. A persistent MOD row, missing row, approved case or posted credit cannot independently close that item.

## Questions ready for approval

These requests are unsent. Start with a blank layout or fictional example. Avoid private attachments, tax identifiers, client details, health information and payment data. Do not ask anyone to create access or change delivery yet.

**ICM Web Reports · ICM Questions in the official directory**

> Does AIL have a supported way to deliver my Personal MTD Production report after each calculation, including a reissue that changes the earlier displayed month? Can an existing report subscription, managed file transfer or read-only service provide both month labels, the report week, calculation time, completion and revision information? Can I see a blank layout covering Global ID and writing-number scope, Weekly Submit 2.1 and Advance Detail 2.3 with signed Production Annualized Premium? Please share the approval process, timing, retention limits and any costs. This is a capability inquiry only.

**Impact / AWS · agency operations or SGA reporting administrator**

> Is there an existing agent-scoped export or notification for newly submitted applications and for every sales note added, changed or cleared before SGA approval? We need the writing number, stable application reference, policy number as printed, note reference, event time, status, revision and explicit approval date when available. Can you show a fictional example with two notes on one application and just one cleared? Which identifiers connect the note list to policy rows? Please omit note text and all client details.

**Underwriting / agency reporting · separate fallback**

> Can a writer receive a restricted daily file or secure notification after GlobeIQ’s Underwriting refresh? Can agency operations send only that writer’s CAS 30-day NTO exceptions and later resolutions? Please identify the refresh cutoff, correction behavior, missing-data behavior, and whether either service supports an approved machine-readable delivery. We only need blank layouts and eligibility information.

## How to decide

1. Prefer an already supported report subscription, service API or managed file transfer. Use a private per-agent receiver with independent access checks and a provider completion marker. Never route private reports through the shared reference index. [SFTP file monitoring](https://learn.microsoft.com/en-us/azure/connectors/connectors-sftp-ssh) is one receiving option if a publisher supports it. No vendor or purchase selected.
2. A report-ready alert proves availability only. Use it to request a supported fetch or notify the agent. A phone upload can work with the desktop off but still needs a person. If neither source can deliver data, keep the authenticated browser as a separately tested fallback, with visible sign-in and freshness status.
3. Test a new fictional publication, earlier-month correction, replay, incomplete file and out-of-scope writer while the workstation is confirmed off. Independently compare the private result against the same report. Separately require a stable policy link, two simultaneous notes, one explicit clearance, an absent same-day tracker row and a CAS warning that survives approval. Never copy a session or weaken MFA.
4. Keep balances private. Balance each personal month independently. A weekly detail file cannot explain an entire month without a verified complete reporting window. Recognize case effects only after [reconciliation](ICM_PRODUCTION_RULES.md). Preserve the original source periods even when Dispatch has rolled into a new production month.

## Local result

The separate offline experiment passed 42 synthetic checks after extraction. In the five-step replay two writing numbers mapped to one fictional payee. One AWS note cleared while the other and a CAS warning remained open. A revised ICM report changed November from $800 to $780 while December stayed at $1,050. A duplicate and a partial revision left both balances unchanged. This is a local validation of proposed rules using invented records and trusted test bindings. It does not establish any live export, entitlement, schedule, reader or desktop-off delivery.

The separate Gmail receipts thread is isolated and pending review. A receipt can help match an ARC submission. It cannot certify sales note resolution, carrier clearance or ICM credit. No change to the release hold.
