# Dispatch · Chrome Web Store submission draft

Prepared December 22, 2026 for the agency owner. Internal working copy. Review against the final extension and the current dashboard before submission. No listing, registration or publication is implied.

## Publisher setup

Use an agency-controlled Google account with two-step verification and reliable recovery. Check for an existing publisher at https://chrome.google.com/webstore/devconsole before registering. The account owner handles developer terms, any fee, truthful trader status, identity and contact verification. Use the actual legal entity or individual when requested. Suggested public display name is Dispatch by George Hunt Insurance Team if consistent with the verified publisher. Use a monitored contact mailbox. Keep credentials, codes, payment details and identity documents in Google's flow.

## Suggested store listing

**Dispatch · Impact Import Assistant**

Review assigned Impact POS policies in Chrome and transfer them to Dispatch for a final check before saving.

Designed for authorized Dispatch users with an assigned Impact Mobile inbox. Sign in to both services in the same Chrome profile. Open the Impact inbox on page one, select Me and All, then launch the assistant from Chrome's Extensions menu.

- Check your inbox and read assigned POS policy details.
- Review policy counts, repeated records, items that need manual attention and routing notices.
- If a session expires, sign back in and resume the review.
- Open POS → Import policies in Dispatch. Confirm both sessions belong to you, then choose Fill Dispatch preview.
- Select Read policies in Dispatch and review the households and changes. You decide whether to save or cancel.

The assistant runs when you start it. It does not schedule imports or save records on your behalf. For a limited test, choose Test first 2 visible POS entries and cancel in Dispatch after reviewing the preview.

## Single purpose

Help authorized agents review assigned policy-service records in Impact Mobile and transfer them into Dispatch's import preview for manual review.

## Permission explanations

- scripting — runs packaged code on the supported sites to identify inbox entries, read visible POS details and fill the requested import form.
- https://mobile.impact.ailife.com/* — reads the signed-in inbox and opens assigned policy details during an agent-initiated review. It uses the existing browser session.
- Optional https://dispatchdialer.com/* and https://www.dispatchdialer.com/* — requested when the agent chooses transfer. Checks eligible tabs for an open import form and fills the selected empty form. Access removal is requested after the attempt.
- If #46 is included, externally_connectable allows those two Dispatch origins to check the installed version. The version check does not send policy records or run an import.
- Review final packaged code for remote code, analytics and data transmission before completing any certification. Do not add broad tabs, storage or all-sites permissions for convenience.

## Proposed privacy disclosure for agency review

The Impact Import Assistant helps authorized agents transfer assigned policy information from Impact Mobile into Dispatch. When an agent starts a review, the assistant examines inbox page content, including entry names, links and lead types, to identify assigned POS entries. It opens POS detail pages and processes visible household and policy information. Depending on the records, this can include insured and beneficiary names, dates of birth, contact details, policy numbers, premiums, coverage, policy status and notes.

The assistant processes the review batch in browser memory. The agent chooses whether to transfer policy text to the Dispatch import form. The assistant checks eligible Dispatch tabs to locate the form. After transfer, Dispatch has a separate copy. Reviewing policies may send phone numbers to Dispatch for opt-out checks before any policies are saved. Closing the assistant or selecting Stop and clear discards the assistant's batch. This does not erase information already transferred to Dispatch, records saved by the agent, or normal browser history. Cancel the Dispatch preview if you do not want to save the import.

If the version check is included, Dispatch can request the extension version to show installation status. The check does not access the inbox.

## Required checks before publishing this text

- Confirm the publisher and support address. The current Dispatch site identifies George Hunt Insurance Team. Have the owner verify the contact, privacy and deletion process, retention, service providers, permitted purposes, security controls and any applicable Google Limited Use disclosures. Confirm authorization to process Impact records and downstream handling of saved data. Publish a complete public policy including extension use before supplying a privacy URL. The existing phone and SMS policy alone is insufficient.
- Review the dashboard's privacy categories against the actual data. Consider identifiers, financial information, website content, links, health information or communications where present. Do not claim zero data handling. Distinguish local processing from transfer to Dispatch and any later use.
- Recommend unlisted for a small pilot only if link-based installation is acceptable. Anyone with the link can install. Verify actual account authorization separately. Consider managed private distribution if access to installation must be restricted.
- Resolve #45 transfer safeguards and reconcile #46 with the corrected batch build. Preserve Chrome 115 minimum and increment the release version. Include agency-approved extension icons. Prepare a 128px store icon, 1280×800 fictional screenshots, and promotional assets required by the dashboard. Verify against the actual release package.
- Provide a safe reviewer route using authorized synthetic test accounts or an approved demo. Do not supply production credentials, live insurance records or screenshots of actual households. Document how to open the inbox, run the two-entry test, review counts, transfer to the preview and cancel. Confirm no real calls, sends or saves.
- Upload the reviewed ZIP with manifest.json at its root as a draft only after owner authorization. Capture the assigned item ID. Test installation and version detection in a controlled profile. Do not submit for review, publish, distribute or enable the Dispatch store link without the owner's release decision.

## Google reference links

- [Developer registration](https://developer.chrome.com/docs/webstore/register)
- [Developer dashboard](https://chrome.google.com/webstore/devconsole)
- [Publishing](https://developer.chrome.com/docs/webstore/publish)
- [Program policies](https://developer.chrome.com/docs/webstore/program-policies)
