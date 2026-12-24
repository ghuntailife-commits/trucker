# ICM transaction and notification reference

[Reconciliation](ICM_PRODUCTION_RULES.md) · [Source directory](SOURCE_DIRECTORY.md) · Research snapshot 2026-12-24 UTC

These are lookup aids. Preserve the raw transaction type and notification trailer as separate fields. Use signed posted production values for accounting. Unknown codes require review and never imply a zero or loss.

| Type | Interpretation |
|---|---|
| SUB / RES | Submission / resubmission. Pair offsets and replacements by policy and run. |
| WTH / DCL / INC | Withdrawal / decline / incomplete. Check actual loss impact. |
| NTO / CAN / LAP | Not taken / cancellation as of issue / lapse. Check first exposure separately. |
| REI | Reissue or reinstatement. Inspect detail before classification. |

| Trailer | Interpretation and handling |
|---|---|
| IPNSF | Initial insufficient funds. For policies submitted on or after 2023-09-01 the first NSF alone has no net production or advance chargeback effect. Flag for follow-up. A later reversal can still carry this trailer. |
| IPNS2 | Second insufficient-funds return triggers withdrawal. Check paired RES entries and WTH. Do not deduct the annualized policy amount again. |
| IPINV | Invalid account. Review banking correction and posted production. Do not label as NSF. |
| IPACL / IPSTP / IPNAT / IPAFZ | Closed account / stop payment / unauthorized / frozen account. Check withdrawal and linked production rows. |
| IPREJ | Prepaid card rejection per older guide. Verify current treatment. |
| NOPRD | No advance or production. Preserve the sale and original ALP. A later removal can restore credit. |
| NOADV | No advance. Production eligibility is separate. |
| CTLBS / VERPH | Controlled business / verification issue. Verify restrictions and resolution. |
| ECADV | Advance exception. No automatic ALP change. |

ARCbot: IPNSF Changes 2023.08.29, effective 09/01/2023, examples 1–3, 2.3 Advance Detail Report Revised 2023.07.27, How to Read the Advance Report. Earlier policies can follow older rules. Live ICM Week 52 demonstrated a zero-impact WTH after a separate reversal. This dictionary remains incomplete.

## Source-specific status names

See the [Impact field guide](IMPACT_FIELD_GUIDE.md). AWS No Adv, No Prod, Trial, Cancel, Standard SUB and MF Exported are upstream values. Mobile MOD statuses and Business Letter Code describe follow-up. Keep these separate from ICM transaction types and notification trailers. Ignore Impact Rejected Banks. An independently observed Bad ACH task remains actionable.
