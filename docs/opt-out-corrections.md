# Do Not Call: what is enforced, and a proposal for correcting a mistake

Status 2026-12-22: enforcement is built in PR #38. The correction workflow below is a **proposal only**. Nothing in Dispatch
can lift an opt-out except the two things that already existed: Undo right after a slip, and George's Clear on the
library's DNC check.

## Four things that stay separate

| What | Meaning | Effect |
| --- | --- | --- |
| Impact `DO NOT CALL` in a phone field | the number was wrong | retired, kept in history, line asks for a replacement |
| Do Not Call result in Dispatch | the person asked | no voice calls to any number on that contact, for any agent |
| DNC check in the contact library | George has not reviewed it yet | same block, never handed out |
| STOP text, carrier flag | no texts | not used for calls, not read by an import |

## Scope

The result is saved on the contact. It does not say which number was meant, so every number the contact has or had is
blocked, and the screen says so. It survives a hand-changed status, a replaced number, a repeat import and a move to
another agent (`Contact.optOut`). A number copied into another household keeps its own block (`PosRecord.stop`).

`kv` key `dispatch-library-dnc` holds one row per blocked number (number, who marked it, when) and a `built` row that says
the list is complete. Agents cannot read it. No migration.

## Before every call

Nothing is dialed without a clear yes (George, 2026-12-22). The screen asks `POST /api/optout { call }` first, then the
carrier step asks again: Twilio in the browser, the cell bridge (before the agent's cell rings and again before the contact
is dialed) and Telnyx. Answers are `ok`, `blocked` or `unknown`.

| Case | Answer |
| --- | --- |
| number is on the list | blocked |
| list complete, number not on it | ok |
| list never built, half built, or being built | unknown, and the server starts building it |
| database error, or no answer in 4 seconds; screen offline or no answer in 7 | unknown |

On `unknown` the agent sees "Call not placed" with **Try again**, auto-dial turns off, and nothing is dialed later without a
press. Calls coming in are not checked. An import reads and saves nothing until its check answers.

## Keeping the list right

- First use and the nightly backup read agents' lists, contacts being moved to an agent or back to the library, and the
  library. If a saved list was missed while reading, numbers are added but the list is not called complete.
- A number is taken off only by Undo (the agent's own mark, within a day, once no list holds it) or George's Clear in the
  library. A contact that was deleted, moved or renumbered frees nothing.

## Limits

| Limit | Class |
| --- | --- |
| While the database is down nobody can call out of Dispatch. That is the rule George chose. | accepted |
| The POS household page has no Do Not Call result (keys 1-9 end at Hung up). Agents have to open Today or Contacts to record one. | required follow-up, Codex (UI) |
| A mark reaches other agents after about 10 seconds, the time to Undo a slip. | optional |
| A mistaken opt-out on a POS household or Hardcard has no reviewer screen. | required follow-up, this document |
| Calls placed outside Dispatch (Quo's own app, a cell phone) cannot be stopped. | cannot be fixed here |
| STOP texts and carrier flags are not read by the voice check. | by design; PR #4 has the shared registry |

## Proposed correction workflow

Build it on PR #4's registry tables, which already keep separate sources and dated events, instead of the interim rows.

1. **Ask.** `request({ contactId, reason, evidence })`. Reason is one of: wrong key, wrong person, number has a new owner,
   customer asked to be called again. Evidence is a call, text or note reference, not free text alone. Any agent, own
   contacts only. The number stays blocked.
2. **Review.** Admin only, never the person who asked. Shows the original event: who, when, which call, recording if kept.
3. **Decide.** `decide({ requestId, version, outcome, number?, note })`. Outcomes: keep, lift for one number, lift for the
   contact. When the original mark did not say which number, the reviewer names it. `version` is the opt-out's last change,
   so a decision made on an old screen is refused.
4. **Recheck.** In the same transaction the server looks for every other hold (another agent's contact, the library, a later
   result, STOP or carrier flag for texts). Lifting one source never lifts another.
5. **Record.** Requests and decisions are added, never edited or deleted. The original tag, notes and call stay as they were.

Customer consent to be called again needs the customer's own message or call as evidence.

### For George to decide

- Who may review: George only (recommended), or managers too.
- Whether "customer asked to be called again" needs written proof (recommended) or an agent's note is enough.

### Needed before building

PR #4's migration, a reviewer screen (Codex), and tests for stale decisions, self-review and a second source still holding.
