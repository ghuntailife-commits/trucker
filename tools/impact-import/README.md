# Dispatch · Impact Import Assistant

Review build only. The extension is separate from the web app. No scheduled background imports or production changes. The user starts a batch in their own signed-in Chrome session when assignments arrive.

## Build and verify

From a repository checkout with npm dependencies installed, run:

    node tools/impact-import/build.mjs
    node --test tools/impact-import/test.mjs

For the optional browser harness provide Playwright with Chromium in the test environment. Run node tools/impact-import/verify.cjs. CHROMIUM_PATH can select an installed binary. All browser requests are intercepted locally. The harness mocks Chrome extension APIs. Test the native permission prompts and session expiry separately.

## Two-entry test, nothing saved

With the assigned Me inbox on page one, click the extension and choose **Test first 2 visible POS entries**. It reads at most two POS entries from the first page and never moves to the next one. It reports unique policies, plan rows including repeats, held entries and routing notices, then offers **Fill Dispatch preview** marked as a test. Read the policies in Dispatch, compare them with Impact and press **Cancel**. The extension never presses Read policies or Save. Impact's routing notice means other policies may sit with another office. Do not choose Check inbox for a limited test.

## Review flow

1. In Chrome Extensions, enable Developer mode and load the unpacked tools/impact-import/dist folder. Review permissions. The required host is mobile.impact.ailife.com only. No password, cookies, clipboard or downloads API.
2. In Impact, start on the first inbox page under Me with unrestricted banks, status, language and search. Use a single run at a time. The extension reads the current inbox, not a date interval. It advances the visible table and returns to page one after a successful scan.
3. Click the extension, then Check inbox. Confirm the POS count before Read POS details. The assistant opens one temporary tab per POS row in sequence. Leave the filters unchanged. Stop and clear to discard. Closing the review tab loses the batch, and Chrome asks first. Browser history may retain visited URLs.
4. For a controlled pilot, compare policy numbers, primary and linked records, riders, premiums, special phone fields and statuses against Impact before any save. Temporary detail tabs first load the Impact inbox for same-origin navigation. An entry that will not open is tried twice, then held by name for a hand check. A lost sign-in, a lost connection or three unopened entries in a row pauses the batch. Sign in again, open the inbox in the same tab and press Resume. Entries already read are kept in the tab and only the rest are read. If the inbox size changed, start again. A paused batch is never offered to Dispatch. A mismatched plan table or conflicting record excludes the affected POS entry and related entries sharing a policy number. Held entries are listed with their inbox names, in this tab only. A later marked pending copy for the same policy and insured is omitted in favor of the preceding non-pending record. If every entry is held, no transfer is offered. Correct the source or review manually instead of bypassing a warning.
5. Only after confirming the same agent in both systems, open the empty Import POS policies dialog in exactly one Dispatch tab. Select the correct hostname. Fill Dispatch preview asks for temporary access to that origin, fills only the empty text field, and requests removal of that permission. It never clicks Read policies or Save. Check the preview count and each household assignment before accepting. Close the dialog to discard. The text stays in the review tab until Stop and clear, so a closed dialog can be filled again.

## Limits

A batch lives only in the open review tab. Nothing is written to disk, so it does not survive closing Chrome or a restart. Chrome has to stay open while it reads. Every new cycle reads the whole assigned inbox again. Dispatch matches by policy number, so records already saved come back as updates and not duplicates. The extension never removes a policy that is missing from the inbox. Do not put raw policy text, detail URLs, tokens or customer screenshots in logs or Git.
