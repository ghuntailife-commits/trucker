# Dispatch · Impact Import Assistant

Review build only. The extension is separate from the web app. No scheduled background imports or production changes. The user starts a batch in their own signed-in Chrome session when assignments arrive.

## Install

1. Unzip `Dispatch-Impact-Assistant-<version>.zip` (Windows: right-click, Extract All) into a folder you will keep, such as Documents\Impact Import. manifest.json sits directly in that folder.
2. In Chrome open `chrome://extensions` and turn on **Developer mode** (top right).
3. Press **Load unpacked** and pick the folder.
4. Press the puzzle piece by the address bar and pin **Dispatch · Impact Import Assistant**.

To update, remove the old version, then load the new folder.

## Use

1. In Impact Mobile open your inbox, page one, with Me and All selected. Press the pinned icon.
2. **Check inbox**, then **Read POS details**. Leave the tab in front while it reads.
3. In Dispatch open **POS** and press **Import policies**. Leave the box empty. Other Dispatch tabs can stay open, on either address.
4. Back in the assistant, tick the account box and press **Fill Dispatch preview**. Chrome asks for access to Dispatch each time; choose Allow. Dispatch comes to the front.
5. In Dispatch press **Read policies**, check every household, then save or cancel.

## Build and verify

From a repository checkout with npm dependencies installed, run:

    node tools/impact-import/build.mjs
    node --test tools/impact-import/test.mjs

The build also writes the ZIP agents install (it needs the `zip` command). Raise the version in manifest.json for every ZIP that is handed out.

For the optional browser harness provide Playwright with Chromium in the test environment. Run node tools/impact-import/verify.cjs. CHROMIUM_PATH can select an installed binary. All browser requests are intercepted locally. The harness mocks Chrome extension APIs. Test the native permission prompts and session expiry separately.

## Two-entry test, nothing saved

With the assigned Me inbox on page one, click the extension and choose **Test first 2 visible POS entries**. It reads at most two POS entries from the first page and never moves to the next one. It reports unique policies, plan rows including repeats, held entries and routing notices, then offers **Fill Dispatch preview** marked as a test. Read the policies in Dispatch, compare them with Impact and press **Cancel**. The extension never presses Read policies or Save. Impact's routing notice means other policies may sit with another office. Do not choose Check inbox for a limited test.

## Review flow

1. Install as above, or load the unpacked tools/impact-import/dist folder from a checkout. Review permissions. The required host is mobile.impact.ailife.com only. No password, cookies, clipboard or downloads API.
2. In Impact, start on the first inbox page under Me with unrestricted banks, status, language and search. Use a single run at a time. The extension reads the current inbox, not a date interval. It advances the visible table and returns to page one after a successful scan.
3. Click the extension, then Check inbox. Confirm the POS count before Read POS details. The assistant opens one temporary tab per POS row in sequence. Leave the filters unchanged. Stop and clear to discard. Closing the review tab loses the batch, and Chrome asks first. Browser history may retain visited URLs.
4. For a controlled pilot, compare policy numbers, primary and linked records, riders, premiums, special phone fields and statuses against Impact before any save. Temporary detail tabs first load the Impact inbox for same-origin navigation. An entry that will not open is tried twice, then held by name for a hand check. A lost sign-in, a lost connection or three unopened entries in a row pauses the batch. Sign in again, open the inbox in the same tab and press Resume. Entries already read are kept in the tab and only the rest are read. If the inbox size changed, start again. A paused batch is never offered to Dispatch. A mismatched plan table or conflicting record excludes the affected POS entry and related entries sharing a policy number. Held entries are listed with their inbox names, in this tab only. A later marked pending copy for the same policy and insured is omitted in favor of the preceding non-pending record. If every entry is held, no transfer is offered. Correct the source or review manually instead of bypassing a warning.
5. Only after confirming the same agent in both systems, press Fill Dispatch preview. It asks for temporary access to both Dispatch addresses and looks at each open Dispatch tab in every window without sending it anything. The text goes in only when exactly one Import policies box is open and empty, and only on the page that was looked at. The box is checked again right before. No box, more than one, text or a preview already there, a tab that does not answer, or a page that changed each stop the transfer with their own message, and existing text is never replaced. Access is removed again afterwards. It never clicks Read policies or Save. Close the dialog to discard. The text stays in the review tab until Stop and clear, so a closed dialog can be filled again.

## Limits

A batch lives only in the open review tab. Nothing is written to disk, so it does not survive closing Chrome or a restart. Chrome has to stay open while it reads. Every new cycle reads the whole assigned inbox again. Dispatch matches by policy number, so records already saved come back as updates and not duplicates. The extension never removes a policy that is missing from the inbox. Do not put raw policy text, detail URLs, tokens or customer screenshots in logs or Git.

## 0.3.3 · Retry held entries only

Keep the original review open. Loading a different unpacked folder alongside it allows the old in-memory batch to remain available. Do not reload, disable or remove the original until that batch has been accounted for. Open the new assistant from page one with the same agent, filters and order. Expand **Retry held entries only** and paste just the numbered held lines from the old assistant, including each reason. Use a private, unsynced clipboard and clear it afterwards. Do not paste policy text or send names to support.

**Check held entries** scans the inbox index. Only unique, exact normalized display names at the expected POS positions qualify. Missing, repeated, truncated or moved names stop the retry. These checks help detect changed assignments but cannot prove identity across sessions. Verify the count before reading and each household before saving. The retry is a separate preview covering only those entries. It does not re-check the previous batch for conflicts. Do not combine or save overlapping or ambiguous records. A fresh full scan is the fallback if the inbox changed or the original batch was lost.

The website needs the shared parser update before transferring AD&D or A70M-1YR. A stale tab refuses these transfers. Malformed rows, conflicting copies and linked holds remain under review. No new permissions.
