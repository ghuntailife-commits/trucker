# Dispatch business rules

## Production periods

Use the production calendar in `src/rules/prodMonth.ts` for production reporting. Each period starts at local midnight and ends just before the next start. December 2026 runs November 30 through December 20. January 2027 starts December 21, 2026. When comparing months, label the period and elapsed days clearly. Calendar appointments keep their actual dates.

Monthly ALP is the usual operating view. Preserve Year and Custom options, standard and trial amounts, and the distinction between a goal and actual results. Retain sales attribution when contacts move.

## Approved Contacts rules · 2026-12-21

These requirements supersede the earlier handoff. [PR #1](https://github.com/ghuntailife-commits/trucker/pull/1) remains under review. Feature approval does not authorize release. Anything outside the approved scope below or existing production behavior is **proposed** until George approves it.

Keep overview cards, work views, side panel, saved filters, columns, density, review flags and the existing visual direction. Use “contacts” in the interface. Keep the Library and full registry restricted to George as admin. Await writeNow on connected returns before removing an agent’s copy.

| Outcome or condition | Required behavior |
| --- | --- |
| Hardcards | Check first. Never auto-return a Hardcard, even when marked Not interested, Do Not Call, manually rested or aged. DNC still protects its number. |
| Hung up | Keep returnOutcome = hungup. Keep assigned and workable. Do not treat as a decline or age it out because of the hang-up. |
| Not interested | Only notint of these two outcomes returns to the Library. Show Aged and Not interested with notes, dial count and history. Hold for 75 days, then permit ordinary handout. No permanent restriction. |
| Eight dials | Rest the number and use the backup next round when available. Keep ownership. No dialRest transfer. |
| Worn out | Keep the existing 14+ dials rule for unreached contacts. |
| Untouched | Keep the existing threshold of at least nine dials and 14 days idle with no future scheduled action, subject to the exemptions above. |
| No-show | Preserve recovery until five tries or 14 days since the latest relevant timestamp. |
| Pause and manual rest | Pause preserves ownership. Explicit rest returns ordinary contacts to the Library. Run the existing opening check and sweep every ten minutes. No tab-switch sweep. |
| Appointments, callbacks, presentations and clients | Preserve scheduled work, dedicated views and attribution. Keep sale and activity history through transfers. |
| Do Not Call | George 2026-12-21 5:57 PM: DNC is **not** a forever block, because it may be a wrong number or an agent mix-up. A DNC contact leaves the agent's list (after the 10-minute Undo window) for the Library with a **DNC check** label. It cannot be picked or handed out until George clears it. A real DNC stays held, or George deletes it. Any number-level suppression holds until George corrects it, and clearing a DNC check should clear that contact's suppression. A transfer, bad number or ordinary decline alone cannot create a DNC. |

Claude's [PR #5](https://github.com/ghuntailife-commits/trucker/pull/5) implements Not interested, Hung up and the DNC check on main's model: Not interested has its own tag (`TAGS.saidNo`), Hung up keeps the legacy combined tag and stays, and the library holds `dncCheck`. Contacts already carrying the legacy combined tag stay with their agent. If PR #1 lands returnOutcome later, map it onto these tags rather than adding a second routing path. See src/rules/engine.ts, src/library/resting.ts and src/library/library.ts.

## Approved suppression requirements

- Interpret only standalone STOP, STOPALL or UNSUBSCRIBE, ignoring case and surrounding whitespace, or an affirmative carrier opt-out flag. Unflagged cancel, end and quit are ordinary messages.
- One server-side registry check per voice call. No extra browser preflight on provider calls. Block known matches. If the registry errors or times out after about 1.5 seconds, allow the call and log a warning. A suppressed number could be called during an outage.
- George alone can correct a mistaken entry. Corrections must not silently clear another valid opt-out.

## Proposed implementation details for review

- **Proposed** · Retain a correction timestamp and admin ID. Remove only the selected source from active checks. Other sources, contact dispositions and carrier restrictions remain independent. A fresh opt-out can reactivate a corrected source.
- **Proposed** · Native phone links use a single server check at handoff because they have no provider webhook. Texts, imports and transfers still require successful verification. Voice outage handling applies only to registry lookups, not authentication failures.
- **Proposed** · Match normalized US numbers across primary, backup and spouse fields on import and handout. Historical ingestion uses primary or fallback backup. Review ambiguous records separately.

## Approved release order

Hold for George’s explicit OK. Work outside calling hours. Apply migration first, then verify table population against a fresh eligible-number count, restrictions, access controls and trigger. Only after those checks pass may the code be deployed. Stop on disagreement. No document, green build or earlier authorization constitutes a new release approval.
