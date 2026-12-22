# Dispatch · Impact Import Assistant

Review build only. The extension is separate from the web app. No scheduled background imports or production changes. The user starts a batch in their own signed-in Chrome session when assignments arrive.

## Build and verify

From a repository checkout with npm dependencies installed, run:

    node tools/impact-import/build.mjs
    node --test tools/impact-import/test.mjs

For the optional browser harness provide Playwright with Chromium in the test environment. Run node tools/impact-import/verify.cjs. CHROMIUM_PATH can select an installed binary. All browser requests are intercepted locally. The harness mocks Chrome extension APIs. Test the native permission prompts and session expiry separately.

## No-save sample check

With the assigned Me inbox on page one, click the extension and choose **Test first 2 visible POS entries**. This reads at most two POS entries on the first page, without advancing. It reports unique policies, plan rows including repeats, and entry positions with additional-policy notices. Compare against what Impact displays. It discards the sample text and never offers the Dispatch transfer step for the sample. A routing notice means other policies may be outside the current view. Opening a detail tab may leave browser history. Do not choose Check inbox for a limited test.

## Review flow

1. In Chrome Extensions, enable Developer mode and load the unpacked tools/impact-import/dist folder. Review permissions. The required host is mobile.impact.ailife.com only. No password, cookies, clipboard or downloads API.
2. In Impact, start on the first inbox page under Me with unrestricted banks, status, language and search. Use a single run at a time. The extension reads the current inbox, not a date interval. It advances the visible table and returns to page one after a successful scan.
3. Click the extension, then Check inbox. Confirm the POS count before Read POS details. The assistant opens one temporary tab per POS row in sequence. Leave the session and filters unchanged. Stop and clear to discard. Closing the review tab loses the batch. Browser history may retain visited URLs.
4. For a controlled pilot, compare policy numbers, primary and linked records, riders, premiums, special phone fields and statuses against Impact before any save. Temporary detail tabs first load the Impact inbox for same-origin navigation. A redirect or session failure stops the batch. A mismatched plan table or conflicting record excludes the affected POS entry and related entries sharing a policy number. Review held positions in the scanned POS order. A later marked pending copy for the same policy and insured is omitted in favor of the preceding non-pending record. If every entry is held, no transfer is offered. Correct the source or review manually instead of bypassing a warning.
5. Only after confirming the same agent in both systems, open the empty Import POS policies dialog in exactly one Dispatch tab. Select the correct hostname. Fill Dispatch preview asks for temporary access to that origin, fills only the empty text field, and requests removal of that permission. It never clicks Read policies or Save. Check the preview count and each household assignment before accepting. Close the dialog to discard.

## Open review items for Claude

Validate the owner and scope on the Dispatch side. Recheck the marked pending exception and household holds, reject partial refreshes, and review weak shared-phone or address matches before storage. Test preservation of edits, opt-outs, history, active call state and Undo. Verify the import preview labels prior declines correctly. No automated save. The row count check catches omitted rows. Compare values within each parsed row to the source during the pilot. Do not put raw policy text, detail URLs, tokens or customer screenshots in logs or Git.
