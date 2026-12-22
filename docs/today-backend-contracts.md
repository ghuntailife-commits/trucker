# Today tab · backend contracts for the redesign

Claude Code, 2026-12-22. Branch `claude/today-backend-contracts`, based on main f3740d8. For Codex, who leads the Today interface.

Nothing here changes who is on Today, the order, eligibility, suppression, resting, the rest sweep or auto-advance. The only engine change is one additive, read-only field (`TodayRow.reason`). A randomized check over 900 synthetic lists (34,179 rows, three configs, focus companies, fresh scoring, saved orders) produced the exact same rows, order and fields as main once `reason` is set aside.

## 1. What Today already has (no new backend needed)

All from `useDialer` (`src/app-store/useDialer.ts`), already passed to the Today page as `d`.

| Redesign need | Data today | Notes |
| --- | --- | --- |
| Active contact | `current` in app/page.tsx (`picked` or `line[0]`) | `Contact` has phones, backup, status, zone, notes, quals, spouse, profile facts, callAt/callLen, holdUntil, pos. |
| Next contacts | `line` memo in app/page.tsx | `line[1..n]` is exactly what auto-advance dials next. Use it, never `d.today` order, for "up next". |
| Queue / pass progress | `d.stats` (`left`, `total`, `done`), `d.pass`, `d.queue` | `d.today` keeps done rows in place; `d.queue` = not done. |
| Callbacks / appointments | `d.appts` (`ApptRow`: status text, called) and `contact.callAt` + `tagKind` | Timed callback stays off Today until its time, then goes to the top (unchanged). |
| Notes and history | `contact.notes` (`notesNewestFirst`), `d.log` (`LogEvent`), `d.calls` (talk seconds), `d.recent` | Brief: `buildBrief` + `useAiBrief`. |
| Dispositions | `d.press(id, DialerKey, opts)`; keys `noanswer, voicemail, callback, notint, bad, appt, hungup, calledinto, dnc` | Hung up ≠ Not interested (different tags, different lifecycle). Keep both buttons. |
| Daily production | `d.stats` (dials, connects, scheduled, presented, sold, calls, avgTalk), `d.sales` (ALP via `saleAlp`) | Goals: `me.dialGoal` (default 100), `me.bookGoal` (3), `me.goal` (monthly ALP). |
| Calling hours | `TodayRow.quiet` ('early' / 'late'), `cfg.callHours` ([8, 21] contact's own time) | Quiet rows stay on, greyed, at the bottom. |
| Deck / lists | `d.deck` (truckers / hardcards / pos), `d.dialList`, `d.listLeft`, `d.pins` | Dialing list replaces the rules' list for the day. |
| Undo | `d.canUndo`, `d.undoLabel`, `d.undo()` | One step per result. |

## 2. New, on this branch

### `TodayRow.reason?: TodayReason` (src/rules/today.ts)

Set on every row the rules build. Missing on rows added by hand ("Added by you") or from a dialing list.

```ts
interface TodayReason {
  source: 'callbackDue' | 'followUp' | 'savedOrder' | 'autoPm' | 'pmRetry' | 'newNumber' | 'fresh' | 'due' | 'extra';
  category: 1 | 2 | 3;        // 1 priority, 2 retry, 3 fresh
  callOrder: number;          // 1 confirm, 2 callback, 2.5 follow-up, 3 no-show, 4 retry, 5 re-approach
  savedAt: number | null;     // index in the last re-sort's order
  callbackDue: boolean;
  focusCompany: boolean;      // My Today "companies first"
  freshScore: number | null;  // only when fresh ranking is on
  sameBlockDials: number;     // time-of-day nudge
  quiet: 'early' | 'late' | null;
  extra: boolean;             // "Extra pass"
}
```

### `src/today/contracts.ts` (pure, tested in test/todayContracts.test.ts)

| Function | Returns | Use |
| --- | --- | --- |
| `explainRow(row)` | `{ headline, details[], source }` | "Why is this contact here". Deterministic, no AI cost. `source` also covers `added`, `list`, `done`. |
| `lineMode({ first, now, anchorActive, anchorAt, sortedOrFiltered })` + `LINE_MODE_TEXT` | `'callbackCutIn' \| 'startHere' \| 'screenOrder' \| 'rules'` | "Why this one is next". Pass the same inputs the `line` memo uses. |
| `localContext(contact, now, cfg.callHours)` | `{ hour, zone, callableNow, opensInHours }` | Local time chip and hold explanation. |
| `contactHistory(id, d.log, d.calls, limit?)` | `HistoryItem[]` newest first: dial, result (reached), note, swap, import, talk (seconds) | Readable call history without parsing notes. |
| `comingUp(d.contacts, now, withinMins = 120, lookBackMins = 30)` | `ComingUp[]`: id, kind, at, mins (calendar `holdMins`), name, overdue, confirmed | Callback / appointment rail. Skips held contacts and callbacks already dialed after their time. |
| `dayProgress(d.stats, { dialGoal, bookGoal }, alpToday)` | dials / booked vs goal with pct, queue, talk, connects, presented, sold, alp, connectRate (null under 20 dials) | Daily goal strip. Same defaults as Home (100 / 3). |

## 3. Proposed, not built (need coordination or George's OK)

1. **Move the `line` memo out of app/page.tsx** into `src/today/line.ts` as a pure `dialLine(...)`. It holds the start-here anchor, screen-order and callback cut-in rules that decide auto-advance. Today it lives inside the page Codex is redesigning, so a UI rewrite could change dialing order by accident. Pure move, same behavior, with tests. Needs Codex to agree on timing since app/page.tsx is Codex's file.
2. **Outbound number on screen for Twilio / Telnyx.** The caller ID is picked on the server (`pickFrom` in app/api/twilio/voice, bridge, telnyx/events) and the browser never learns it. Only Quo shows a suggested line. Proposal: the voice routes write the chosen `from` (and `why`) to the call's existing `quo_events` row, which `useTwilio` / `useTelnyx` already read for AMD, and the hooks expose `activeFrom`. No change to which number is picked. Touches live call routes, so it waits for George's OK.
3. **Projected end of queue.** `stats.left` × median seconds between dials today (from `d.log`) gives "about 1 h 40 m left at this pace". Cheap and client-side; build if Codex wants it.

## 4. Rules the interface must keep

- Order and eligibility come only from `buildToday` and the `line` memo. Sorting or filtering the table changes the dialing order on purpose (George, 2026-12-03); say so on screen.
- A timed callback that comes due cuts in, except one that was already due when the agent picked a start row.
- Booked contacts leave Today at once; sold and presented-today never show.
- Quiet (off-hours) rows stay visible, at the bottom.
- Enter on the selected row calls; Enter on another row selects it (#14 fix).
- Keyboard result keys, auto-advance countdown, Undo and the incoming-call card stay as they are.
- Say "contacts", never "leads".
