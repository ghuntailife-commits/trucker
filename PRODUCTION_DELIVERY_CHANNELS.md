# Agency integrations · Browser-free delivery

T-030 · December 24, 2026 Central · Proposed · Release HOLD · [Discovery](PRODUCTION_DISCOVERY.md) · [Previous worker proof](PRODUCTION_OFFLINE_PROOF.md) · [Workflow](PRODUCTION_WORKFLOWS.md)

## Decision

Use the existing server to track what Dispatch already knows. For new carrier data, prefer a scheduled, restricted file delivered by the provider or agency, or a documented read-only service integration. Test one personal ICM feed first. Offer private phone intake for fallback. Keep the browser access study separate and unchanged.

**The receiving side has live evidence. Automatic carrier publication is open.** A server can find a new file without the agent's desktop. A file must reach it first. No new recurring jobs or permissions were enabled.

## Evidence

- On main 1eadf74, [Vercel](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/vercel.json) schedules a daily [Drive reference scan](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/app/api/cron/arc-folders/route.ts) for 09:30 UTC. [Google connection code](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/live/supabase.ts) requests offline authorization, read-only Drive and Gmail send. It does not request Gmail inbox reads. A separate route, service-owned access checks and private storage would be required for personal material.
- A read-only aggregate check on the existing ICM training folder found a December 24 scan record matching the scheduled minute, no reported error, zero pending and zero failed reads. Two independent, paginated Drive metadata checks found stable revision IDs and file digests on three selected guides. All three file modification times matched the existing Dispatch index. This checks file discovery and saved metadata. It does not establish who initiated the run, PC power state, a live payee feed, exact document contents or completeness of a report.
- [Spotter folder processing](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/src/arc/folders.ts) is designed for shared training. It can use AI to handle scans and remove deleted references. Never put agent reports, attachments or client letters there. Use isolated access, explicit retention and separate revisions. Never log document names or message text.
- [Questionnaire sender](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/app/api/forms/send/route.ts) returns a Gmail ID on an accepted message. [The dialog](https://github.com/ghuntailife-commits/trucker/blob/1eadf742d8f6fd0a8a23a78f4089e75013f934e1/app/ui/questionnaires.tsx) reports success and closes without using that ID. With a future approved change, bind the request, insured, exact destination including CC, attachment set and approved version to an attempt before the send. Record the returned ID privately. Missing IDs or uncertain outcomes need reconciliation before any retry. Show “Gmail accepted” separately from “AWS follow-up recorded” and “Carrier cleared.” Never send from a preview. This evidence needs no inbox permission.
- The payee entry in [the directory](SOURCE_DIRECTORY.md) is hosted on Varicent. [One third-party ICM v10 project](https://github.com/equinoxfitness/easy-icm-runner/blob/936f0f14967b177f353bf9c1947ff1d70a516f6d/README.md) documents process automation in a different organization. It establishes a vendor-specific question for the administrator. It provides no evidence that AIL offers a payee API, has configured a report job or authorizes this software. No third-party code was used. Do not automate a personal sign-in or copy sessions.
- AIL training sections 2.0 Compensation Reports, 2.1 Weekly Submit and 2.3 Advance Detail explain publication, print views and transaction fields. They do not confirm a recurring delivery option. Keep interim hold dates separate from releases. Reconcile the signed Production Annualized Premium, writer and section. A transaction label such as RES alone does not establish direction. Follow [ICM accounting](ICM_PRODUCTION_RULES.md).

## Options in priority order

| Route | When the desktop is off | What it can prove |
|---|---|---|
| Dispatch event and reminder | An existing server event or a previously verified deadline can drive follow-up. | An agent action, accepted email or approaching due date. Cannot infer receipt, posting or clearance. |
| Provider-run delivery | AIL or an authorized agency service publishes a complete read-only file on schedule or after a correction. A restricted receiver validates it. | A validated period and scope after reconciliation. Start with personal MTD Production for both displayed months. Add Weekly Submit and Advance Detail for case-level evidence. |
| Impact feed or case notification | Ask separately about approved delivery of submitted policies, sales notes, SGA dates, MODs and status changes. A report-ready alert can trigger an availability check. | An alert alone cannot set a balance, update source freshness or clear a requirement. Keep item identity and current source revision. |
| ARC confirmation copy | Evaluate a dedicated approved inbound route if copies contain a stable confirmation. Use a verified sending source, exact attempt and unambiguous match. | A candidate receipt for review. A bank change, insurance election, signature, note or final clearance needs separate evidence and authority. |
| Phone-initiated delivery | If a report can be saved from the phone, the agent can place it in a private intake location. The server handles the following steps. | A manual source step, useful even with the PC off. Mobile availability and actual formats need verification. |

A provider may deliver by a restricted managed transfer or another approved route. An agent-owned, unshared Drive folder cannot receive direct uploads from a third party. A trusted receiver could deposit a private copy with independent source provenance. A supported service might also deliver directly to the private receiver without Drive. Choose one scheduler and one canonical record per event. No Google Sheets, Monday Arias production email, Rejected Banks, desktop automation or shared training index.

## Private intake experiment

The independent package Dispatch-Delivery-Checks.zip passed 48 synthetic Node 24 tests after extraction. It includes a Drive v3 metadata adapter with an injected reader, a local SQLite journal and classification examples. Tests cover duplicate and out-of-order content, reissued bytes, changed bytes at the same timestamp, interrupted pagination, missing files, private-folder access, changes of actor or location, restarts and ambiguous receipts. [Google’s discovery schema](https://github.com/googleapis/google-api-python-client/blob/66adda091c795bee356fa5289e3093226c92ad7d/googleapiclient/discovery_cache/documents/drive.v3.json) distinguishes binary revisions and checksums from ordinary file metadata.

Only fictional fixtures exercise the prototype. The live metadata cross-check used independent connections. No real reader, credential, provider delivery, safe parser, encrypted store, deployed scheduler or application change is included. Verify authorization and actual bytes again before consuming an object. An unchanged file check must never advance the report’s effective date.

## ARC reply matching

**December 24 · Proposed private pilot.** A delivery form copy is useful evidence of an attempted ARC submission. Policy Issue replies can quote the original form even when the email conversation and direct message references differ. Reopen requests use a separate template. Keep the Monday Arias summary excluded.

- Start with a trusted mailbox connection and a verified source. A subject, a sender name or a successful check on a mail service’s domain alone is insufficient. Separate original copies, forwarded messages, Policy Issue replies and automated acknowledgements before extracting any fields.
- Restrict processing to authorized agent and writer scope. Detect the exact delivery form. Preserve the policy number as text and require agreement between subject and body. Compare policy, agent number, insured, request type, call date, call time, COD amount as printed, recode flag, advance flag and billing-change flag. Use only authorized transient comparisons. Never log form values, email bodies or banking information. Never rely on the requesting mailbox to establish writer identity.
- Compare all earlier copies in the permitted scope. Missing, ambiguous or contradictory evidence goes to review. A later attempt can be a different requirement. Never select by recency alone. A unique candidate links a reply to a possible attempt. Independently verify the target insured, MOD, revision and attempt before any case action. Keep multiple replies and deduplicate per account and immutable message ID. Thread ID is an unreliable join.
- Read the current response separately from quoted history. Keep a received COD and an outstanding signed amendment independently visible. Distinguish acknowledgment, routed for review, extra documents requested and processing confirmed. An email never automatically clears the MOD, changes credit or causes a repeat submission. Preserve Complete By and flag review if a deadline is approaching.
- Keep original case material out of Spotter, notifications and AI processing. The isolated matcher passed 48 synthetic checks including reversed order, missing or repeated fields, reply conflicts, different mailboxes and identical submissions. Require unseen examples and independent verification of dispositions and case links before expanding. No production importer exists.

**Unattended option.** Keep the current send-only grant separate. For a future pilot prefer an approved dedicated intake mailbox with an explicit allowlist. A Gmail label filters results but does not make a mailbox-wide grant label-only. Header access supports discovery but cannot compare quoted fields. Use approved read-only body access only in the isolated mailbox or have an authorized agency receiver supply the minimum required evidence. Never enable inbox forwarding by default. [Gmail API discovery schema](https://github.com/googleapis/google-api-python-client/blob/66adda091c795bee356fa5289e3093226c92ad7d/googleapiclient/discovery_cache/documents/gmail.v1.json).

Use one server scheduler and paginated label reads for a small pilot. [Watch](https://developers.google.com/workspace/gmail/api/guides/push) can later signal changes with renewal and a catch-up scan. Commit the [history cursor](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list) after all pages and durable receipts. On an expired cursor perform a bounded resync with deduplication. A notification proves no case outcome. Keep ICM and AWS source freshness independent.

## Specific upstream test

Unsent question for the AIL or agency ICM administrator, subject to George's approval before contact.

> Does our Varicent setup already produce an agent-scoped export after the ICM production calculation runs? Can it deliver one fictional or redacted personal MTD Production report with both displayed months and a subsequent corrected version to an approved restricted destination? Please identify the effective week, run ID, writer, scope, completion marker, revision order, delivery timing, access approval, retention and cost. Can the same supported route provide Weekly Submit and Advance Detail by policy?

For Impact, ask separately whether existing distribution can supply AWS policy number, insured reference, note status, SGA dates, MOD identity, revision and deadline. Start with an empty schema. Never infer from common sign-in that the two products expose the same automation features.

A passing test requires a genuinely new report and a correction while the desktop is confirmed off, no browser session, a duplicate replay, partial delivery, an alternate-agent access denial and a private preview that independently matches the source. Require approval before connecting any real feed. Leave portal writes, email changes, recurring jobs and deployment disabled.

## ICM and AWS follow-up · December 24

[ICM and AWS delivery pilot](PRODUCTION_SOURCE_PILOT.md) lists verified guide links and three unsent inquiries. Check the existing ICM Web Reports and AWS distribution options first. GlobeIQ is a nightly underwriting cross-check. CAS lists cases at risk of NTO. Neither replaces AWS sales notes or ICM credit. The new 42-test experiment used fictional reports only.
