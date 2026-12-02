# Change log: v27 sheet → web app

Changes from the v27 Google Sheet, and why. "George" = approved by George; "Brief" = follows the written rules in the brief; everything else keeps the intent of the old feature.

| Date | Change | Why |
| --- | --- | --- |
| 2026-11-26 | Platform: web app with one shared database instead of ~20 sheets | George |
| 2026-11-26 | "Unverified" number status dropped; new numbers, rests and promoted backups leave status blank | George |
| 2026-11-26 | Main number bad and backup already known bad: both numbers cleared, contact goes to Needs Number (v27 only did this when the backup was already in the main spot; otherwise it just marked Bad) | Brief section 6 |
| 2026-11-26 | Every contact has a permanent ID; actions find the contact by ID, so "that row moved, re-sort" can no longer happen | Safety (wrong-number incident) |
| 2026-11-26 | Callback tries, no-show tries and the last automatic swap are stored on the contact itself, not in hidden script storage keyed by tab + row | Counts could attach to the wrong person after sorting |
| 2026-11-26 | Rest length is its own setting (7 days). v27 read it from Rules G11, the same cell as the "8 or more dials" spacing, so changing one changed the other | Clarity |
| 2026-11-26 | All date logic runs on Eastern time explicitly, including daylight-saving changes | Server may run in another time zone |
| 2026-11-26 | Today list is computed by the app (same filters and ranking as the old Today!C5 formula), not by a live spreadsheet formula | Speed: no 2.5 s recalculation |
| 2026-11-26 | Backup-number double-press guard (90 s) kept separate from the main Dial +1 guard (2 min) | Same as v27 sidebar |

## 2026-11-26: Today is one big list
- The three-panel dialer (queue, big card, side) is replaced by one full-width list. The contact being dialed is an open row with the Call button, facts, history and keys 1–6 inside it.
- Picking a result closes that row (marked done with a check) and opens the next one, scrolling it into view. Auto-dial works the same way.
- Click any row to open it. The Dialer/List switch is gone since the list is now the dialer.

## 2026-11-26: Today matches George's mockup
- Navy console look with serif headings, top navigation (other pages come in later stages), search, day/night.
- "Today's Call Queue" title with pass number and progress, and an 8-number strip: left to dial, dials, connects, scheduled, called into, presented, sold, ALP today.
- Full-width queue table with filter tabs (All, Callbacks, No-shows, New numbers, Retry, Fresh), Auto-dial, Re-sort and Export CSV. Done rows dim, sold rows green, the current contact highlighted.
- "On the line" panel: big green Call button, backup number, result keys 1–6, note, history and research, plus Up Next.
- Appointments & called into list with status pills (hover a row for Sold / Presented / No-show / Move), and a dials & connects by hour chart with the best window.
- New shortcuts: N note, U undo, R re-sort (plus 1–6, C call, / search, S skip, B backup).

## 2026-11-26: Contacts and Needs Number pages (stage 4)
- Contacts: every contact on every list, with group tabs, list filter, search, sortable columns, and Export CSV of what is shown.
- Contact details: edit any field. Every change is listed before it is saved; numbers are checked (10 digits, not already marked bad, not on another contact). Add a note, see notes and activity, Open in dialer, Delete (with a confirm; logged dials stay; Undo works).
- Add contact and Import: the sheet's Import columns (First, Last, Phone, Job, Company, City, State, LinkedIn, Backup, Notes). Paste from a spreadsheet or pick a CSV. A check step shows each line's result (imports to which list, or skipped as a duplicate, Do Not Call, given to another agent, unknown state) before anything is saved. Hardcards import option.
- Needs Number: three lists (needs a number, needs a new number after a bad number, cannot find). Type numbers in the rows; they are tied to the contact, so a list that changes while you type can't misplace them. Review and save shows what will and won't be saved and why. Cannot Find marks with a dated note; Return sends them back.
- Bad numbers are now recognised however they are written (214-555-0101 and (214) 555-0101 are the same number).
- Today: dialed rows are highlighted green again, like the sheet. Sold rows are a deeper green.

## 2026-11-26: Today list logic v2 (George approved all 7 ideas)
- Fresh share lowered to 20% overall and set by time of day: 25% before noon and 12 to 3, 20% from 3 to 6, 10% after 6 PM. Retries reach people far more often in the afternoon and evening (36% and 57% vs 13% and 14% for fresh), so evenings go mostly to retries and callbacks.
- Automatic same-day second try: a morning no-answer comes back next up after 3 PM without a re-sort.
- Fresh contacts ranked by George's own results (company, job, state booking rates). Switches on after 200 dialed contacts with at least 5 booked; until then import order is kept. The call screen shows "Good match" with the reason.
- Appointments: confirm the morning of (Confirm today / Confirmed pills and a Confirmed button), a Text reminder button that opens the phone's texting app with a ready message (sending through Quo comes later), and a warning when booking more than 2 days out.
- Quick qualifier tags on the call screen (Married, Kids, age range, Union, Has coverage, Homeowner), saved on the contact and in the CSV export.
- Reach by dial number chart (dials 1 to 10 shown separately, then 11+) next to the by-hour chart.
- Bad-number matching now compares digits, so formatting differences no longer hide a known bad number.

## 2026-11-26: Calendar and result forms (stage 5)
- Sale form matches the sheet's popup: Trial or Standard, ALP, monthly premium, whole life coverage, ADB (blank = none), optional email and notes. Same checks and the same dated note, shown as a preview before saving. A sale is dated at its appointment when that was in the last 7 days.
- No-sale form matches the sheet's: the 8 objections (pick any), what stopped it, optional follow-up date and notes. Follow-ups show on the calendar.
- Booking an appointment takes an optional email for the calendar invite. Calendar events use the sheet's title and details (30 min appointments, 10 min callbacks, "CALL BACK -" prefix).
- New Appointments page: the week at a glance (appointments with confirm status, callbacks, follow-ups, sold / presented / no-show), week stats (booked ahead, confirmed, show rate, sold), a details panel with Confirm, Text reminder, Sold, Presented, No-show, Move, and a "Needs a result" list (called into, past appointments with no result, appointments with no time).
- "Add to my calendar" downloads .ics files until Google Calendar is connected at go-live.
- Calendar sync rules ported from syncAppointments: match by phone, soonest upcoming time, never write back to a contact that is not Scheduled. Change: callback events are skipped (v27 reported them as "not tagged Scheduled").
- Database: migration 0002 adds the new sale, no-sale and contact fields and a calendar sync log.

## 2026-11-26: Results page (stage 6)
- One Results page replaces the Results, Sales, No Sales, Best Times and Daily Summary tabs, with subtabs: Overview, Sales, Presentations, When & where to dial, Daily history. Range switch: this month, last 30 days, all time.
- Overview: the 8 ratio tiles, funnel with the biggest drop, "What the numbers say", daily production, weekly conversion trend, last 7 days vs the 7 before, where the dials went, reach by dial number.
- Sales: latest sales table (all the Sales tab columns, CSV export), month ALP vs an editable monthly goal with pace marker, trial and standard ALP, biggest sales, where sales come from, cumulative ALP with a goal line, ALP by day, sales by weekday and time of day.
- Presentations: production funnel, presented vs sold by week, the objection donut, presentations this week, recent no-sales, follow-ups due.
- When & where to dial: reach rate, fresh vs retry, by dial number, weekday, hour and list, the weekday × hour heat map. Rows with fewer than 30 dials are grey so a lucky streak isn't read as a trend.
- Colors mean the same thing on every chart (dials blue, connects teal, scheduled violet, presented gold, sold green, trial orange, no-show red), with separate day and night shades. Hover or tap any bar or tile for its exact numbers.
- Demo: the build can load a read-only copy of an agent's sheet (scripts/real-seed.ts → realdata/, git-ignored, never committed). Demo data now saves in IndexedDB because a full sheet is too big for localStorage.

## 2026-11-26: Change a result from its card (George)
- Click any card on the Appointments week (sold, presented, no-show or follow-up, past or future) and use "Change this result": switch it to Sold, Presented not sold, No-show, or book it again, or edit the sale or no-sale details.
- The old record is taken out and the new one is saved on the same date, so the Sales list, Results and the Activity Log all read as if it had been entered right. The contact gets a dated "Result changed" note. Its tag only changes when that result is still the latest thing that happened. Undo puts it all back.
- Callback cards can now be marked Sold or Presented, or booked as an appointment, straight from the card.

## 2026-11-26: Clickable Results, follow-ups on Today (George)
- Every chart on Sales and Presentations opens the records behind it: bars (by day, weekday, time, cumulative, presentations this week, daily production), the objection donut and its table, the biggest-sales and source rows, the weekly presented-vs-sold rows, and the trial / standard tiles. A side sheet lists those sales and no-sales; open one to go to the dialer, call, edit it or change the result.
- Recent no-sales and Follow-ups due rows open the same way.
- Fixed ALP by day: the stacked bars had a gap between standard and trial (a style from the form buttons leaked into the chart).
- Today: a "Presented, not sold" contact with a follow-up date shows up as "Follow-up" on that day, right after callbacks, and stays (marked with its date) until it has been dialed. New Follow-ups filter tab. A follow-up call can set a callback.
| 2026-11-26 | Stage 7: roles. George is admin (everything, all agents), Austin and Gracie are agents (their own contacts), the boss sees the Team page only (results and totals, no contact details). Demo has a "Viewing as" switch in place of sign-in | Plan, George said go |
| 2026-11-26 | Team page: leaderboard by ALP, team totals, ALP by week and dials by day per agent, and each agent's health check and coaching note | Plan |
| 2026-11-26 | Settings (admin): each agent's goal, Quo switch and number, Monday note switch; the calling rules (was the Rules tab). Every save shows the list of changes first | Working rules (preview before saving) |
| 2026-11-26 | Daily health check: passed appointments with no result, do-not-call numbers on other contacts, late callbacks and follow-ups, duplicate and short numbers, sales with no email, contacts with no time zone. Shows only; changes nothing | Plan |
| 2026-11-26 | Quo built in for George and Gracie: Call dials through Quo, "Text with Quo" with a preview, call and text events from Quo saved on the contact. Never dispositions on its own | George |
| 2026-11-26 | Monday coaching note for every agent: last week against the week before, what went well, one thing to work on, best hour, goal pace. Preview now, emailed at go-live | George |
| 2026-11-26 | Monthly goal moved from each agent's Results page into Settings (still editable from Results) | So George can set everyone's |
| 2026-11-26 | Health check: "Look" items (like follow-ups that passed with no call) did nothing when clicked. Every item now opens its list, with "Open in dialer" on each row | George's bug report |
| 2026-11-26 | Call brief on the dialer for callbacks, follow-ups and no-shows only: who they are, where it stands, an opener, what to watch for. Rules-based in the demo; Claude writes it from the notes at go-live (falls back to the rules version) | George approved for those three |
| 2026-11-26 | Profile menu (top right): Settings, Integrations, monthly goal, keyboard shortcuts, export my contacts, night mode, reset demo, sign out. New Integrations page: Google sign-in, Calendar, Quo, Claude AI, Gmail, number finding | George |
| 2026-11-26 | Boss can no longer read the note text on sales and no-sales; Team page gets amounts and objections through two totals-only functions (migration 0004) | George asked that agents see only their own data |
| 2026-11-26 | Number sheet: each agent gets their own new Google Sheet for finding numbers. On Needs Number, tick contacts and Send to number sheet (preview first). Every 2 minutes the app reads the sheet: numbers that pass the usual checks (10 digits, not marked bad, not on another contact, name matches the Contact ID) are saved to the contact; the rest stay on the sheet with the reason and show as Needs a look. Status is written back on the sheet, Cannot find works from the sheet, each upload can be undone, and an optional switch sends new bad numbers automatically. Demo uses a pretend sheet; migration 0005 and src/numbers/google.ts for go-live | George |
| 2026-11-26 | Number sheet now laid out exactly like the Needs Number tab on George Truckers: banner, NEEDS A NUMBER on the left and NEEDS A NEW NUMBER on the right, same columns (LinkedIn, Tab, Row, Old Number, Notes), same widths, yellow type-here columns. Contact IDs and the app's status sit in hidden columns; saved rows turn green, rows that need a look red (reason in a note), done rows grey. "Cannot find" in Finder Notes marks Cannot Find | George |
| 2026-11-26 | Time zone filled in automatically: from the city and state (cities on the other side of the line in split states like Tennessee, Kentucky, Florida, Indiana, Texas), else from the phone's area code. Applied on import, when a number is found, when moving from the sheet, and to every current contact with a blank zone (7,148 of George's) | George |
| 2026-11-26 | Calling hours: a contact is on Today only between 8 AM and 9 PM in their own time zone, so after 9 PM Eastern the list fills with Central, Mountain and Pacific contacts where it's earlier. Arizona has no daylight saving | George |
| 2026-11-26 | Appointments: sold, presented and no-show cards sit at the time the appointment was booked for (read from the notes), not the moment the result was entered (a no-show entered two days late showed at the entry time) | George's report |
| 2026-11-26 | The app is now Dispatch: George's logos (day and night versions switch with night mode), browser tab icon, app icons and web-app manifest in public/ | George |
| 2026-11-26 | Sidebar menu on the left with an icon for each page (Home house, Today sun, Appointments calendar, Contacts contact book, Needs Number #, Results bar chart, Team people). Folds down to icons and remembers it; on a phone it slides in from the menu button. Badges: left to dial, results to enter, sheet rows that need a look | George |
| 2026-11-26 | Home screen (the logo goes there, and the app opens on it): daily note on the month's production against goal, what it takes a day, today so far, appointments left, what's waiting and the week against last week; month pace chart; cards for Today, appointments today, waiting callbacks/follow-ups/no-shows/new numbers, this week's coaching focus, recent sales, health check and numbers | George |
| 2026-11-26 | Home: goal bar split into standard (green) and trial (yellow); month chart rebuilt as stacked standard and trial ALP against an even pace to goal, with a y-axis, the goal label inside the chart, and a hover/tap tooltip for each day; daily note adds the standard/trial split, sales needed at your average sale, last month at this point, and who to call first; appointments card shows the next day's bookings when today's are done | George |
| 2026-11-26 | Contact library (admin page, was the Lead Library sheet): filter by state and given/not given, pick contacts or the first N, pick the agent, review (licensed states, already given, duplicates and Do Not Call skipped), send, undo. Counts per state and per person. Demo uses made-up library contacts; migration 0006 | George |
| 2026-11-26 | Profile menu: My licensed states, set by each agent; the library only sends contacts in those states | George |
| 2026-11-26 | Results, Sales: Add a sale for company leads, referrals and other sources. Counts toward ALP and goal, not close rate; shows its source on the sales list | George |
| 2026-11-26 | Follow-ups after a presentation: the dialer shows only Sale, Still no sale and No answer (keys 1-3). A no-answer brings it back the next day; after 3 no-answer calls it drops off Today | George |
| 2026-11-26 | The top bar no longer repeats the page title | George |
| 2026-11-26 | Page name back in the top bar (smaller); the big heading under it is gone | George |
| 2026-11-26 | Results, Daily history: fixed the table being pushed left (dates cut off, Imported column out of view); all columns fit, the day stays in view when scrolling sideways, and days with sales but no dials are no longer greyed | George |
| 2026-11-27 | Whole team on Dispatch: all 20 people from the Truckers Registry, new "team lead" role (Braga, Bradley) who see only their own people on Team, "Under" setting, Team page filter by team. Contact library stays admin-only. |
| 2026-11-27 | Go-live wiring: sign-in (Google or emailed link), data saved to the live database in parts (one per list, one per month of activity), team leads read their team only, admin-only switch-over that reads every agent's sheet once (read only) with times to the second, previews counts, saves on Confirm and checks counts after. Database file: supabase/live.sql. |
| 2026-11-27 | Home chart drawn at true size. Agents' licensed states save live. Quo live: texts send through the server (/api/quo/send), webhook (/api/quo/webhook) stores calls, texts, recordings, transcripts and Quo summaries; Claude writes short call notes from transcripts; events land on the contact's notes. Database file: supabase/live-quo.sql. |
| 2026-11-26 | Sort any table by clicking its column headers (Today, Contacts, Needs Number, Contact library, Results, Team). Needs Number opens "best first": licensed states, people talked to before, companies that bought, easy to find, mixed across companies. |
| 2026-11-26 | Needs Number best-first: score tiers with companies taking turns inside a tier (no strong contact drops below a weaker one), better employer matching, lists that pick up and states with presentations count. |
| 2026-11-26 | Coaching tab (agents with Quo, George sees all): Claude tags each transcribed call (outcome, objections, went well, try next); objections and outcomes, a weekly note from Claude, every call with its recording. Needs `ai_tags` column (supabase/live-quo.sql). |
| 2026-11-26 | Contact library: drag contacts onto an agent card to send (review first); Import CSV (any column order, preview first); "Bring over Lead Library" reads the sheet once, read only, leaving out contacts already given out, with no state, or already known. |
| 2026-11-26 | Needs Number: search box, Show 100/500/1,000/All, Export CSV (ticked, or everyone shown), Import numbers (fills the boxes by Dispatch ID or name for review and save). Visible scrollbars and Show picker on long lists (Contacts, Contact library). |
| 2026-11-26 | Home note redesign: theme of the day (weekday themes, holidays), quote of the day by theme (perseverance, wisdom, patience, chasing success, positive mindset), headline number, and tiles instead of sentences. |
| 2026-11-26 | Contact library: State column and state picker; Lead Library button asks Google for spreadsheet access itself and resumes. One agent per contact: a send checks every other agent's contacts (phone or name + company); an uncalled copy is taken off the other agent's list, one they are already working is skipped. Library imports skip anyone already on any agent's list. |
| 2026-11-26 | Today dialer: three more results, Hung up (7), Called into (8) and Do not call (9). |
| 2026-11-26 | Home: Morning Wisdom replaces the quote of the day. 125 entries in 12 themes, each with source (translator named; King James for scripture), what it means, a reflection and today's intention. Sources, distribution and left-out quotes in docs/morning-wisdom-sources.md. Mobile tiles fix. |
| 2026-11-26 | Shift-click to pick a range (Contact library, Needs Number, Move between agents). Contact library: "Move between agents" opens any agent's contacts (search, state), tick or shift-click a range, pick who gets them, review (licensed states, duplicates), move. History and tags go with the contact, with a "Moved from" note. |
| 2026-11-26 | Home tiles (To goal, Today, Appointments, This week…) open their page. Morning Wisdom: 18 more Simon Arias entries from his GRINDcast talks (149 in all). |
| 2026-11-26 | Admin "View as" picker in the top bar: open any agent's Dispatch as they see it, with a banner and Back to mine. |
| 2026-11-27 | Google Calendar: Connect on Appointments. Appointments and callbacks go on the agent's own Google Calendar (contact invited when there is an email), kept up to date every few minutes; moving one in Google moves it in Dispatch with a note. Needs supabase/live-calendar.sql and GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in Vercel. |
| 2026-11-26 | Appointments as a real calendar: hours down the side, every appointment a 30-minute block, open time shows as empty space ("Open · 2:30 PM" on hover), drag appointments and callbacks to a new half hour (List view still there). Call and Text buttons on every client panel (Appointments, Contacts, Results); Text uses Quo when it is on. |
| 2026-11-26 | Appointments: + New event (or click open time on the calendar) to book a contact's appointment or callback at that time, or add your own event (lunch, meeting) with a length. Own events show as busy time, drag to move, edit or delete from the side panel. |
| 2026-11-26 | Calendar delete: right-click any block for a menu (Call, Text, Mark confirmed, Move, Open in dialer, Cancel appointment / Remove callback, or Edit / Delete for your own events); Delete or Backspace removes the picked block; Cancel link in the side panel. Cancelled contacts go back in the calling list with a note; Undo works. Coaching groundwork: calls now record opener, how far the call got, and each objection with the agent's answer and whether it saved the call. |
| 2026-11-26 | Coaching: Team Playbook tab (everyone): objections with the rebuttals that save calls (Dispatch counts tries and saves), what contacts say, openers, tips, trends and what the coach learned. Learns every morning at 6 AM ET from the team's transcribed calls (vercel.json cron), George can press Learn now. Ask the coach chat for every agent. Teach the coach (George only): paste scripts and notes the coach weighs against real calls. |
| 2026-11-26 | Agent control over Today: right-click a contact (or the ⋯ at the end of the row, or More by Skip) to Call next, Add to Today, Replace (off Today today, the next contact fills the spot), Pause until resumed, Rest 75 days, or Remove from my contacts (goes back to the contact library with notes and history, picked up when George opens the library). Contacts: same menu on right-click, Call next / Pause / Rest buttons, a Paused · resting group with Resume. My Today settings: how many contacts, fresh/retry mix, which lists. |
| 2026-11-27 | Calendar: drag the bottom edge of your own events to make them longer or shorter; New event warns when the time overlaps an appointment, callback or your own event (or has passed). |
| 2026-11-27 | Today is always built: contacts outside their calling hours (before 8 AM / after 9 PM their time) stay on the list, greyed and at the bottom, with a note on the dialer, instead of the list going empty at night | George |
| 2026-11-27 | Calendar: own events can repeat (every day, every weekday, every week); drag or stretch one to change just that one; delete this one or all repeats | George |
| 2026-11-27 | Calendar: working hours per agent (greyed outside them) and a "Next 3 openings" button with a line to read out or text | George |
| 2026-11-27 | Call brief shows the AI notes from the last call and "What we know": facts Claude gleans from each transcript (still with the company or left, job, hours, best time, family, what they had going on that day, coverage, who decides, personal). Shows for any contact with a past call, not only callbacks, follow-ups and no-shows. Older calls are re-read once in the background | George |
| 2026-11-27 | Claude writes the call brief in its own words (from the notes, last call and What we know); the rules draft shows until it arrives and if the AI is off. The next contact's brief is written ahead | George |
| 2026-11-27 | Booked appointments and callbacks carry prep notes: a Prep box on Appointments (Claude's brief, last call, What we know), and the same notes on the calendar event. Never on an invite the client receives | George |
| 2026-11-27 | Quo works for an agent with their own Quo account (Gracie): per-agent keys QUO_API_KEY_<ID> and QUO_SIGNING_KEY_<ID> on Vercel; their calls, texts, recordings and AI notes land in their Dispatch | George |
| 2026-11-27 | Settings: sign-in email per agent (iCloud, Outlook, Gmail), with a confirm before saving | George |
| 2026-11-27 | Dialer: click the green call button (or C / Enter) to end the call and pick the result; the timer also stops by itself when Quo reports the call ended | George |
| 2026-11-27 | Fix: AI call notes failed since the coaching tags were added (Opus 5.5 refuses a forced tool choice). Now asks with tool choice auto; missed calls get their notes on the next Dispatch open | Bug |
| 2026-11-27 | Each agent picks their own time zone (profile menu); all their times and day boundaries follow it, saved with their account | George |
| 2026-11-27 | Dialer: Call backup / Call main button dials the other number right away (ends the current call timer) | George |
| 2026-11-27 | Appointments calendar shows the agent's own Google Calendar events as busy time (read only), and openings and double-booking warnings count them | George |
| 2026-11-27 | Google Calendar: the agent's own events (lunch, meetings, repeats over the next five weeks) go to Google too, not only appointments and callbacks | George |
| 2026-11-27 | Needs Number: new Find today tab. Tick contacts, Add to Find today, then send just that list to the number sheet | George |
| 2026-11-27 | Wide, clickable scrollbars on the long tables and lists (Needs Number, Contacts, Today, library, calendar) | George |
| 2026-11-27 | Google Calendar: Dispatch takes over the events your old sheet already made (same person, same time) and removes its own extra copies, so nothing shows twice | George |
| 2026-11-27 | Admin only: Search every agent. All agents button (or the search box's last row) looks through every agent's contacts; click one to open that agent's Dispatch on the contact | George |
| 2026-11-27 | Today: a number found for someone never dialed shows as Fresh, not New number | George |
| 2026-11-27 | Contacts the admin imports for another agent also go to that agent's inbox, so the agent's open Dispatch can't wipe them; Dispatch checks the inbox every minute, on focus and on Re-sort | George |
| 2026-11-27 | Admin on another agent's Dispatch: every change (add, import, edit, remove, notes, results) goes through the agent's inbox and shows on their open screen within a minute; nobody saves over anyone | George |
| 2026-11-27 | Admin imports now also skip anyone already on another agent's Dispatch (by phone, backup or name + company) and say whose list they're on | George |
| 2026-11-27 | Admin: tick contacts on the Contacts tab (shift-click for a range) and Move them to another agent, with the same review as the library's move | George |
| 2026-11-27 | Saving never wipes someone else's changes: if another screen changed a contact list since this one last saved, the two are merged contact by contact. Open screens on an old version reload themselves between calls | George |
| 2026-11-27 | System status page (admin, profile menu): per agent saving, open screens and versions, waiting changes, Quo events, AI notes, Google Calendar sync; red/amber/green; refreshes every minute | George |
| 2026-11-27 | A follow-up call (still no sale, or sold on the follow-up) no longer counts as a new presentation, unless they were booked again; follow-up no-sales show as Follow-up on Today | George |
| 2026-11-27 | More no-sale reasons: Uninsurable (health), Not eligible, No bank account / payment method, Lost job / income change, Wants to shop around, Bad past experience, Not interested | George |
| 2026-11-27 | Home: clicking an appointment opens its card on the Appointments page (Sold / Presented / No-show / Move), not the dialer | George |
| 2026-11-27 | Local match for calls: when an agent has several Quo numbers, the Call button says which line is closest to the contact (same state, then time zone, then main). Texts stay on the main number (Quo plan limit). |
| 2026-11-27 | Presentation coaching from Google Meet: transcripts on calendar events are matched to the contact and read by Claude (outcome, objections and answers, the close, why it didn't close). Coaching > Presentations, contact notes, weekly note, Ask the coach and the Playbook. |
| 2026-11-27 | Meet presentations: the first check reads the last year of transcripts; recordings that match no contact are listed to pick a contact or skip; "Wrong contact?" moves a presentation; Coaching gets a Last year range. |
| 2026-11-27 | Home: Recent feed ("11 new contacts delivered!", appointments booked, sales). Contacts: Assigned column (date a contact arrived on that Dispatch), sortable. |
| 2026-11-27 | Meet presentations: reads every calendar the agent can edit (Gracie's APPOINTMENTS calendar), not just the main one. Needs the calendar.calendarlist.readonly permission. |
| 2026-11-27 | Team feed: leads assigned, sales with ALP, presentations with the no-sale reason and bookings, posted by each agent's screen (kv dispatch-team-feed via /api/feed). Sage-green notes bottom left; yours say You / For you. Home Recent shows the whole team. Needs Number: Assigned column, sortable. |
| 2026-11-27 | Hung up (or Not interested) with Spanish or another language in the note moves the contact to a Non-English list, noting the list it came from. |
| 2026-11-27 | Meet: recordings whose title is a phone number or a person's name are read even when that contact isn't on the agent's Dispatch (coaching still counts); the year-back read runs again once. |
| 2026-11-27 | Redeploy so the site picks up Austin's Quo keys. |
| 2026-11-27 | My Today: up to 500 contacts (team limit up to 1,000), Fresh only / Retries only, time zones on Today, companies first (pick from top companies or type one). |
| 2026-11-27 | Gentler auto-reload after an update: waits 3 minutes (several updates = one reload), then only when the tab has been in the background a minute or untouched 10 minutes; otherwise a banner with Reload now. |
| 2026-11-27 | Bring over sheet work (admin): read an agent's old sheet read only, preview, then send the contacts it worked since a time you pick, plus their activity, sales and no-sales, to their Dispatch. Contacts Dispatch dialed later are left alone. |
| 2026-11-27 | Appointments: a callback whose time has passed now has No answer and No-show buttons. |
| 2026-11-27 | An outgoing Quo call now counts as a dial, even with no result tapped. Calls within an hour of a tapped result or another Quo call count once. |
| 2026-11-27 | Redeploy so Bradley's Quo keys are picked up. |
| 2026-11-27 | My texts (profile menu): each agent rewrites their texts for each moment (confirmation after booking, night-before, morning, 1 hour before, no-show follow-up, missed call, follow-up) and makes their own. Text with Quo opens the one that fits; booking from Today opens the confirmation to check and send. |
| 2026-11-27 | Incoming Quo calls show on screen: who is calling (name, company, list, result, last note) with Open contact. Needs call.ringing ticked on each Quo webhook. |
| 2026-11-27 | Hanging up in Quo ends the call in Dispatch within a few seconds (checks every 3 seconds during a call). |
| 2026-11-27 | Texts sent from the Quo app go on the contact too (message.delivered); Dispatch's own sends aren't doubled. Quo notes are saved word for word, so a client's text like "tomorrow 2pm" no longer sets a callback. |
| 2026-11-27 | The default booking confirmation text ends with "Reply STOP to opt out." (needed for texting registration). |
| 2026-11-27 | Public pages for texting registration: /privacy, /terms, /sms-consent (George Hunt Insurance Team). |
| 2026-11-27 | Dispatch calling (Twilio), off until turned on per agent in Settings: calls from the browser from the team's local number, call bar (mute, keypad, hang up), incoming calls ring the agent who called them last, recordings and voicemails on the contact, "This call may be recorded" notice. |
| 2026-11-27 | Prettier Call button: round phone icon, "Call <first name>" over the number; on a call it pulses with a red End button. |
| 2026-11-27 | Local match picks the same area code first, then state, then time zone. |
| 2026-11-27 | Settings > Dispatch calling > "Get local numbers": counts the team's contacts by area code, suggests one number per state plus the busiest area codes, shows the monthly cost, then buys and sets them up (calls, texting group, caller-ID registrations). |
| 2026-11-27 | Spam watch: each number rests after a daily number of calls (default 100) and the next-best number takes over; calls per number today in Settings. |
| 2026-11-27 | Follow-up emails from Dispatch for every agent: after Sale the policy summary email, after No sale the no-cost benefits email (also from a contact's menu). George's wording and look, filled in from the result, AD&D certificate as their own PDF, the standard blank one or signing digitally, Will Kit / AIL Plus / Child Safe Kit attached, preview and a test to yourself first, sent from the agent's own Gmail and noted on the contact. "My email signature" in the profile menu. Needs the Gmail API on in Google Cloud and each agent to Connect Google once more. |
| 2026-11-27 | Dispatch calls get transcripts (Twilio Voice Intelligence) and Claude call notes + coaching tags like Quo calls; voicemails too. Settings > Dispatch calling > Transcribe calls (on). |
| 2026-11-28 | Today: a contact that filled in after the last re-sort stays on the list as done once dialed, instead of vanishing and being replaced (the done count no longer gets stuck). | George |
| 2026-11-28 | Picture texts (MMS): a per-agent Picture texts switch in Settings (needs Dispatch texting). The text box can add the agent's saved card or any picture, shrunk to send reliably; about 3 cents each. | George |
| 2026-11-28 | Phone tab: Messages (texts as conversations like a texting app, unread, reply, pictures), Missed calls (every unanswered incoming call, after hours tagged, voicemail, call back / text / done) and a Keypad. Incoming Dispatch calls now log how the ringing ended. Ring my cell hidden: calls ring the app only. | George |
| 2026-11-28 | Called into: asks right away how it went (Sale / No sale / No-show); a sale or no sale after calling in counts as a presentation, even for someone presented before. The Called into stat counts each contact once. Keypad centered with Recent calls beside it. | George |
| 2026-11-28 | My voicemail greeting (profile menu, agents with Dispatch calling): record it in Dispatch (saved as a phone-quality WAV), type it for a natural voice to read, or keep the standard one. Callers hear the greeting of the agent the call rang for. | George |
| 2026-11-28 | Tidier menus: Bring over sheet work removed; the profile menu is grouped (My setup, Team, More); Settings has tabs (Team, Calling & texting, Dialing rules). | George |
| 2026-11-28 | My profile: each agent picks a photo and the name the team sees (their screen, Top dialers board, team feed). The official name stays in Settings and reports. | George |
| 2026-11-29 | Removed Integrations and Switch over from sheets from the menu. New "Email meeting overview…" on the contact menu: Claude writes the opening from the call and Meet notes (or type your own), key points in George's wording, optional Gold/Silver/Bronze coverage options, next step and sign-off. | George |
| 2026-11-29 | Policy summary and no-cost benefits emails: when the contact has call or Meet notes, Claude writes a tailored opening (editable). | George |
| 2026-11-28 | My AD&D (profile menu): agent's sponsor name, agent code and adopted signature; the standard AD&D certificate in emails goes out with the agent side filled in (Agent, Simon Arias, (412) 235-2385, date delivered, bottom agent line) and signed. | George |
| 2026-11-28 | Speed pass: checks for new calls/texts slow to every 30 s when Dispatch isn't in view; board, feed and inbox pause while hidden; phone lookups use the index instead of scanning; time limits on the Twilio text, status, recording and bridge routes; System status shows database size. SQL: dispatch-speed-indexes-2.sql. | George |
| 2026-11-28 | Telnyx as a backup carrier for Dispatch calling: Settings > Calls go through (Twilio or Telnyx), "Set up Telnyx" makes the calling profile, browser phone connection and numbers app and points the Telnyx numbers at Dispatch; calls pick the local number, record, run the voicemail check for auto-dial, ring the agent for incoming calls and take voicemail. Texts stay on Twilio. Not yet on Telnyx: the recording notice, ring my cell, sound bars | George (Twilio turned voice off) |
| 2026-11-28 | Telnyx calls are recorded from answer and transcribed by Telnyx (Deepgram, two voices told apart); Claude writes the notes and coaching tags as for Twilio calls. Voicemails are transcribed too | George ("works the exact same as Twilio") |
| 2026-11-29 | All Claude features moved to Sonnet (call brief, coaching, Ask the coach, Team Playbook, Meet summaries; call notes and email openings already were), medium effort. System status shows AI spend by feature (today, 7 days, month), counted by Dispatch from each answer's token use | George (cost) |
| 2026-11-30 | Settings > Team > Add agent: name, sign-in email, who they're under, team, goal, licensed states; puts them on the sign-in list and team settings, then shows how they sign in | George |
| 2026-11-30 | Settings > Dispatch calling > Telnyx: "Get Telnyx numbers" finds one number for each of the busiest uncovered area codes, shows the cost, and buys them on "Buy" (up to 20 at a time). New numbers are added to Dispatch automatically | George |
| 2026-11-30 | Telnyx texting: Settings "Texts go through" Twilio or Telnyx. Set up Telnyx now also makes a "Dispatch texts" messaging profile with every number on it. Texts go from the number the contact last heard from; replies and failed texts land on the contact like Twilio's. Needs Telnyx 10DLC approval; picture texts stay on Twilio | George |
| 2026-11-30 | Imports take Excel (.xlsx) files as well as CSV: Import contacts, the contact library and Needs Number "Import numbers" read the first sheet. Old .xls files get a "save it as .xlsx or CSV" message | George |
| 2026-11-30 | Contact library: one "Import contacts" button opens a choice of a CSV or Excel file, or the Lead Library sheet (was two buttons) | George |
| 2026-11-30 | Team feed: a booking (or any news) shows once. Another screen posting the same news no longer re-shows it, each browser remembers what it showed, and a second "scheduled" result for the same contact within 30 minutes is not announced again | George |
| 2026-11-30 | Contact library: "Date uploaded" column (sortable), set when contacts are imported or sent back by an agent; earlier ones show a dash. Contacts tab column renamed "Date assigned" | George |
| 2026-11-30 | Settings > Telnyx keeps the last 300 events (was 20), keeps Telnyx problems in their own list, and says whether there were any today. Calls per number today now lists Telnyx numbers and still works when Twilio is unreachable. | George |
| 2026-11-30 | Presentations: Meet transcripts and Gemini notes from a meeting that is on no calendar event (an instant meeting whose link was texted) are now found in Drive and paired with the appointment that starts within 45 minutes of it; any that fit no appointment are listed so the agent picks the contact | George |
| 2026-11-30 | Presentations: Claude now says whether a Meet recording was a real presentation; ones that were not (agent alone, a meeting that ended in seconds, office talk) are dropped and never read again, including ones already listed | George |
| 2026-11-30 | Telnyx calls: Dispatch plays its own steady ring in the headset until the contact picks up (the phone company ring sometimes went quiet while the call was still ringing) | George |
| 2026-11-30 | Team feed notes go away by themselves after 8 seconds each (each on its own clock; holding the mouse over them keeps them up) | George |
| 2026-11-30 | Results and Team: "Today" range added (Results also gets "This week") | George |
| 2026-11-30 | Make the backup number the main one by hand: "make backup main" next to the backup number on Today (Undo puts it back), and "Make the backup the main number" in the contact form (review, then Save) | George |
| 2026-11-30 | Auto-dial (Telnyx) no longer skips call screeners: it only hangs up on a voicemail greeting that ends in a beep, so the agent stays on through Google and iPhone call screening | George |
| 2026-11-30 | Team notes slide in from the left and slide off to the left when they go. Pressing No answer after Dispatch already logged the unanswered call no longer shows the yellow "extra click ignored" banner; Voicemail or a typed note in that moment is still added to the notes without counting another dial | George |
| 2026-11-30 | Telnyx calls: the screen ends an unanswered call itself after 35 seconds if the server's 30 second limit never arrives | George |
| 2026-11-30 | The call bar opens into a card in the bottom right corner on any page: who the contact is, the last note, what we know, a note box, result buttons, call controls and who is next. An arrow shrinks it back | George |
| 2026-11-30 | A text sent from Quo no longer leaves two identical notes when Quo reports it twice at once | George |
| 2026-11-30 | Home has a Live sales card: every sale on the team as it happens, with Like and Comment like a social feed. You can delete your own comments. Other agents' contacts are never named | George |
| 2026-11-30 | Live sales is a vertical feed, and the seller gets a note when someone likes or comments on their sale | George |
| 2026-11-30 | Library import says where each left-out contact already is (in the library, given to whom, with which agent, or twice in the file), with a list to open. Rows with no name no longer match each other | George |
| 2026-11-30 | The Sale / No sale question after Called into stays until answered (a double click used to close it), with an Answer later button | George |
| 2026-11-30 | Library: Date uploaded and its sort also work for contacts uploaded before the column existed (the time is read from the contact id) | George |
| 2026-11-30 | Home: Live sales sits in the slot under Top dialers, beside This week's focus | George |
| 2026-11-30 | System status: a Check Quo button on each agent asks Quo about their workspace (numbers, webhook address, events, on or off) and says in plain words what is wrong. A webhook that arrives with the wrong signing secret is now remembered and named | George |
| 2026-11-30 | Check Quo no longer says a webhook is missing when Quo just does not list hand-made webhooks | George |
| 2026-11-30 | Live sales: cleaner look (ALP badge, sales today, liker faces, chat-bubble comments), quick emoji reactions, an emoji picker and GIFs (GIPHY search once GIPHY_API_KEY is on Vercel; GIPHY and Tenor links work now) | George |
| 2026-12-01 | Needs Number: tick a group, then drag any ticked row onto the Find today tab to add them all (drag an unticked row to add just that one). |
| 2026-12-01 | My business card (profile menu): upload once, add it to texts with one tap (now through Telnyx too), and tick "Attach my business card" on follow-up emails. |
| 2026-12-01 | Today: Truckers / Hardcards switch. Today dials one or the other, never mixed; switching builds that list fresh and stops auto-dial. |
| 2026-12-01 | Auto-dial voicemail (Telnyx): a beep now wins over an early 'person' guess, and the screen watches for it 75 seconds instead of 40, so more voicemails hang up and move on by themselves. |
| 2026-12-01 | Hardcard photos: upload on the contact (Today and Contacts), open big, download, and add to a text in one tap. Contacts > Hardcard photos uploads many at once, matched by file name. |
| 2026-12-01 | Callbacks with a time stay off Today until that time, then go to the very top. |
| 2026-12-01 | Reminders: a card 10 minutes before an appointment and when a callback is due; click to open the appointment or the dialer. Desktop notice too when Dispatch is in the background (if allowed). |
| 2026-12-01 | Today: right-click a row > Start dialing here; each result moves to the next contact below. |
| 2026-12-01 | Health check: a passed appointment opens on Appointments (Sold, Presented, No-show) instead of the dialer. |
| 2026-12-01 | Hardcard photos: hover a thumbnail to zoom it inside the panel; click opens it right in the panel (no dark full-screen view). |
| 2026-12-01 | Calling through the phone app (Quo) no longer pops up Chrome's "Leave site?" box when a save is still in progress. |
| 2026-12-01 | Hardcard photos bulk upload takes a whole folder or a .zip file; photos named after the contact match automatically. |
| 2026-12-01 | Appointment and callback times are typed in the contact's time zone (3pm for a Central contact = 3 PM CT, 4 PM on an Eastern calendar). The preview shows both clocks; add "et" (or ct/mt/pt) to pick a zone. |
| 2026-12-01 | Phone tab text threads show pictures: ones you send (from now on) and ones contacts send. Click a picture to open it full size. |
| 2026-12-01 | Phone tab texts, iMessage style: time headers (Today 2:47 PM), a time under each group of texts, Sent/Delivered on your last text, tappable links and phone numbers, emoji and quick replies, paste or drop a picture, and unsent drafts kept per conversation. |
| 2026-12-01 | Call card: tidier layout (even buttons, company on its own line) and a context box: no-show date and tries since, when they booked, callback asked/set for, presented date and objection, dial number, last tried, last talked. |
| 2026-12-01 | Production months: December 2026 starts Nov 30, so Nov 30 sales count for December everywhere (Home, Results, Team, goal pace). Other months start on the 1st unless added to src/rules/prodMonth.ts. |
| 2026-12-01 | Incoming Telnyx call: Send to voicemail now closes the card (it came back while the call finished ringing). |
| 2026-12-01 | Pop-up windows (Text, etc.) no longer close when you select text and let go of the mouse outside them; they close only on a click that starts outside. Profile menu now opens above reminder cards. |
| 2026-12-01 | Auto-dial no longer turns itself off when a new Dispatch update reloads the screen: the reload now waits until auto-dial is off. |
| 2026-12-01 | Calendar: Day, Week, Month and List views; Today and arrows; jump to a date; search; Show menu (Google events, callbacks, results, weekends); keys T, arrows, D/W/M/L. |
| 2026-12-01 | Calendar colors like Google Calendar: a color for each kind of event, four ready-made schemes, a color for any single event (right-click or details), soft or solid blocks, hour height, week starts Monday or Sunday. Saved per agent. |
| 2026-12-01 | Calendar: click and drag on open time to make an event that long; Duplicate; all-day events; reminders per event (5 min to 1 day) and for appointments; guests and a Google Meet link on your own events (sent through Google Calendar). |
| 2026-12-01 | Team calendar (admin and team leads): your agents' appointments and callbacks on your calendar, one color per agent, each can be hidden. |
| 2026-12-01 | Booking link: turn it on in Colors & settings and text it to contacts; they pick an open half hour and it lands on your calendar as a confirmed appointment. |
| 2026-12-01 | My headset (profile menu): pick the speaker and microphone Dispatch calls use. Right-click menu on the calendar no longer closes by itself. |
| 2026-12-01 | Claude connector (Settings > Calling & texting): a private link that lets a Claude task text contacts from Dispatch's numbers (send_text, get_thread, list_numbers). Refuses anyone who texted STOP; an idempotency key stops double texts. |
| 2026-12-01 | Moving a booked appointment (drag on the calendar, or Move) no longer counts as a new booking or a dial, and no longer posts "booked an appointment" to the team. It just changes the time, with a note. |

## 2026-12-01 4:15 PM
- Typed appointment and callback times are the agent's own clock again (ET); the preview still shows the contact's time, and texts still say the time on the contact's clock.
- Bookings count once per contact: booking the same person again within 12 hours (a move, a fix) no longer adds a booking. Also cleans up moves logged before today's fix.
- Call buttons on Appointments and Contacts call through Dispatch, like the dialer.

## 2026-12-01 5:05 PM
- Call-backs to a team Telnyx number ring the agent whose contact it is: in Dispatch if they call from Dispatch, else forwarded to their Quo number, else their voicemail. Only people who are nobody's contact ring the admin.

## 2026-12-01 5:15 PM
- Start dialing here remembers the rows from the picked one down, so a result that re-sorts Today or drops a contact never jumps back up the list.

## 2026-12-01 5:25 PM
- Settings > Calling & texting: a "Calls go through" choice per agent (Team, Twilio or Telnyx), so one agent can try a carrier before the whole team.

## 2026-12-01 5:35 PM
- My time zone: a new choice is saved to the account before the screen reloads, so it no longer flips back to the old zone.

## 2026-12-01 6:15 PM
- Faster auto-dial: an unanswered auto-dial call rings 20 seconds (was 30), the next contact comes 1 second after a result (was 3), and right away after No answer, voicemail or an unanswered call.

## 2026-12-01 7:15 PM (branch, not live)
- Auto-dial: a contact who picks up and hangs up on you within 15 seconds is marked Hung up by itself (under 3 seconds: No answer, a dropped call) and the next call starts. Longer calls still wait for your result.

## 2026-12-01 7:25 PM
- An agent on Twilio while the team is on Telnyx can still answer incoming calls on the team's Telnyx numbers in Dispatch (the Telnyx phone stays signed in for answering).

## 2026-12-01 7:35 PM
- Settings > Calling & texting: "Forward incoming calls to" per agent. Calls on Telnyx numbers go to that phone; calls on Twilio numbers ring Dispatch and that phone together.

## 2026-12-01 9:55 PM
- No-cost benefits and policy summary emails: a third Certificate choice, "Signing link". Paste the client's AD&D signing link; the email asks them to sign there and no certificate is attached.

## 2026-12-02 10:45 AM
- Sale forms: ALP fills itself in as monthly premium × 12 while you type the monthly (Monthly premium now comes first). Typing your own ALP keeps it.

## 2026-12-02 11:20 AM
- A contact who texts back "yes" (or "confirmed", "see you then", a thumbs up, or an iPhone Liked on your text) to an upcoming appointment is marked Confirmed by itself, so the calendar shows the Confirmed color. Replies that ask to change the time are left for you.

## 2026-12-02 12:15 PM
- Every call counts as its own dial: calling someone twice and then tapping a result is two dials (it used to be one when the calls were within an hour). A result still stands for the call it was tapped on, so one call plus its result stays one dial.

## 2026-12-02 1:20 PM
- Coaching > Search transcripts: search the full text of call and presentation transcripts (a medication, a doctor). Presentations now keep their whole transcript; older ones are fetched again from Drive, no Claude cost.
- Check now on Presentations looks back a year for transcripts not on an event, including ones shared from another Google account.

## 2026-12-02 3:10 PM
- Twilio auto-dial hangs up only on a real voicemail (greeting ending in a beep), not on call screeners that ask who is calling. Twilio now waits for the greeting to end (up to 30 s) before deciding.

## 2026-12-02 4:20 PM
- Coaching > Presentations: slide-by-slide scorecard for the Hardcard & Catch-Up deck (each part covered and scored 1-5), coaching focus, score, length, talk share, referrals, objections with the answers that worked, plans offered, buying signals, agent-by-agent table for George. Older presentations are read again for the scorecard.
- Meet: uses the fullest Meet file on a meeting (an 11-second transcript no longer hides Gemini's notes); a meeting Claude called "not a presentation" is read again when a new file shows up.
- Appointments: Text opens a small window with the whole text conversation (Saved texts button for templates).
- Auto-dial (Twilio): once the agent has talked on a call, it never hangs up on its own (a call screener's ringback was taken for a voicemail beep).

## 2026-12-02 4:35 PM
- Texts (Phone tab and the Appointments window): History button shows the contact's result, dials, no-shows and every note; Send from Dispatch/Quo switch for agents with both; pictures, your card and hardcard photos always offered when picture texts are on (picking one sends from Dispatch).

## 2026-12-02 4:35 PM
- Presentations: a Meet file already read for one calendar event is not read again for another event at the same time, and a presentation read twice shows once.
