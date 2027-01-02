// How Dispatch works, for "Ask about Dispatch" in Help & ideas (George, 2026-12-20). Plain how-tos; Claude answers
// only from this. Keep it current when a feature changes. No names of team members here.
export const GUIDE = `
# Dispatch how-to guide

## Getting around
- The menu on the left opens each page: Home, Today, Phone, Appointments, Contacts, Needs Number, Results, Coaching, Training, Ask Spotter, and (admin only) Contact library and Admin. "Fold to icons" at the bottom makes the menu narrow.
- Your picture in the top right corner opens the profile menu: My profile (photo and name), My texts, My reminders, My headset, My voicemail greeting, My email signature, My business card, Incoming call ring, Cash value calculator, night mode, and Sign out.
- The search box at the top finds any contact by name, phone, company or plain English (for example "Texas no-shows over 50").
- Help & ideas (the navy ? at the bottom of the menu) answers questions about Dispatch and sends problems or ideas to the admin as a ticket.

## Home
- "Start my day" (or "Keep dialing") opens Today and starts calling. The line under it shows how many contacts are left to dial, callbacks waiting and your next appointment.
- The rings show today's dials and booked appointments against your daily targets. The admin or your leader sets the targets.
- The dial streak counts workdays in a row with at least one dial. Sundays don't break it.
- Week ahead shows booked appointments for the next five working days. Red days have nothing booked yet.
- Morning Wisdom is the daily quote; "Hide the reflection" folds it.
- The month chart shows standard and trial ALP against an even pace to your goal. Hover a day for details.
- Top dialers today shows the team's dials, reached, booked and presented. The month leaderboard can rank by ALP, sales, presentations, booked, dials or close rate.

## Today (the dialer)
- Today is your call list for the day, sorted so callbacks, follow-ups and no-shows come first, then fresh contacts.
- The "Dialing:" picker at the top chooses which list you call: My Today, your saved lists, Dispatch lists (Callbacks, No-shows, Follow-ups, Fresh, Dialed not reached, Lost deals, Seniors 65+, Under 50, Hardcards) or "Make a list" with your own filters (states, time zones, ages, dials, last called, words in notes, area codes and more).
- Press Call (or the green call button) to dial through Dispatch. After each call set a result: No answer, Left voicemail, Callback, Scheduled, Not interested, Sold and others. Keyboard keys 1 to 9 set results quickly (7 Hung up, 8 Called into, 9 Do not call).
- Auto-dial moves to the next contact by itself. An incoming call shows an Answer button even during a call; "End call & answer" hangs up and answers.
- If a number is refused by the carrier, Dispatch marks it No answer and keeps going.
- Today settings let you set the dial range (for example only contacts with 0 to 5 dials).
- The Truckers / Hardcards / POS switch changes which deck Today builds from.
- POS (sidebar, only for agents the admin gives POS access in Admin > People): existing AIL policyholders from Impact. The goal of the call is to add coverage to their policy. The POS page opens one household at a time (up/down arrows move to the next; "List view" shows the inbox with age, client since, owner, coverage, premium, city/state, numbers, last activity, dials and call notes). The top shows Today's stats for POS calls only. A household page shows the policyholder, coverage in force, premium, client since, a note when several people in the house each have their own policy, and every policy in Impact's own layout with a Dispatch bar on top (click the bar to fold a policy). The right sidebar dials the household: every number with its own Call button, Dial all (calls them back to back), Dialpad, Text, and result keys 1-9 (No answer, Voicemail, Callback, Appointment, Sold, Presented no sale, Not interested, Wrong number, Hung up) with a time box for callbacks and appointments. Sold and Presented are recorded like any presentation and show under POS in Results (All / Truckers / Hardcards / POS switch). DO NOT CALL on an Impact phone field is just a wrong number from the form: it shows in red with a box to type the right number. "+ Add a family member" adds a person. Referrals: add name, relation and phone, and each becomes a contact on the Referrals list. POS texts (sorry I missed you, policy review, thank you + referrals) are editable in My texts and send through Quo or Dispatch. "Import policies" takes Impact policy text or .txt files with a preview before saving. Contacts has a POS section too. POS contacts never go back to the contact library.
- A contact rests automatically after 8 dials on a number and switches to the backup number next round.
- Not interested contacts leave your list for the contact library about 10 minutes after the call (so Undo still works). Do not call contacts stay on your list for 3 days with calls and texts blocked, then go to the library. Marked one by mistake? Within 3 days, open Contacts > Review > Do Not Call, open the contact, press Marked by mistake and type a short reason. The appointment and notes come back, and the admin sees who did it. After 3 days only the admin can clear it. You can only take off a mark you made yourself. If the person texted STOP, texts stay blocked. Hung up stays on your list and is tried again. Do not call contacts are checked by the admin before anyone gets them again. Hardcards never leave your list.
- Every text (yours, automatic reminders, the Claude connector, Dispatch or Quo) is checked right before it goes. A number on Do Not Call, or one that texted STOP, is never texted. If Dispatch can't check Do Not Call at that moment, the text is held and NOT sent, and you see "Try again in a minute"; it never sends by itself later. Pressing Send twice, or a retry, never sends the same text twice (the same words to the same number within 10 minutes count as one text). If the phone company never confirms a text, you see "couldn't confirm whether this text went out": check with them or wait 10 minutes before sending it again.

## Contacts
- The Contacts page lists every contact on your list. The colored view buttons filter by status. The deck switch flips between Truckers and Hardcards.
- Under Review on the left, Bad numbers lists every contact with a number you marked bad and have not replaced, even when the backup number took over. Open one, type the right number when you find it and press Save number: it becomes the main number and the working one stays as the backup. Stop looking takes the contact off that list without changing anything else. Do Not Call lists the contacts you marked.
- Tick States and Status to filter. Click a row's ▸ to open it in place: Call, Set a result, Text, Add to Today, Call next, Pause, Rest, Resume, Email & forms, Full record & edit, Move to another agent, Back to library.
- "Import" adds contacts from CSV or Excel files (several files or a whole folder at once).
- Back to library sends ticked contacts to the admin's contact library (With numbers tab, tagged Aged) with their notes and history.
- The Notes column shows the latest note. Edit any column in the full record.

## Phone (texts and calls)
- Messages lists text conversations. The green Call button calls the person. "Contact info" shows their status, numbers, details and notes; "Open full record" opens the contact.
- Every contact is always texted from the same Dispatch number, and always called from the same Dispatch number. If your calls go through Twilio, calls and texts share one number. If your calls go through Telnyx, texts still go from a Twilio number, so the contact sees one number for calls and one for texts (the admin picks this in Settings > Calling & texting). If a contact's number isn't one of the team's any more, the call or text is held and Dispatch says why. It never goes out from a different number.
- Missed calls lists calls you missed with Call back. Keypad dials any number.
- You can add a picture, your business card or hardcard photos to a text when picture texts are on.
- Calls forwarded to your cell still show in Missed calls if you don't answer.

## Appointments
- The calendar shows booked appointments, callbacks (pink with a phone icon), confirmations and no-shows. Click one to open its card: Call, Text, Confirm, Showed, No-show, Reschedule, Delete.
- Notes on an appointment or callback: click it, type in the Notes box and press Enter. Edit and Delete sit under each note (Undo works). Right-click > Add a note does the same, and New event has a note box when booking. Notes also show in the contact's history and on your Google Calendar event, except when the client is invited to it.
- Calendar settings (gear) set colors for each kind and the Google Calendar sync.
- Reminder texts: set them up in the profile menu > My reminders (night before, morning of, 1 hour before). Morning-of and 1-hour texts always send when on.
- A reminder card pops up when an appointment starts, with Call, Text and Dismiss.

## Sales and results
- Set a result of Sold to record a sale (face amount, premium, ALP, standard or trial). Dispatch asks before saving a second sale for a contact already sold.
- Results shows your funnel, sales, presentations, dialing and history. Leaders switch between Me and Team at the top and tick people on or off to see any group.
- "No prod" on a sale marks it as not produced; it stays as a close but its ALP becomes 0. "Count it again" undoes it.
- Policy summary and no-cost benefits emails are sent from the contact's Email & forms menu.
- My emails (profile menu) changes the wording of every part of the emails Dispatch sends for you: greeting, headings, boxes, payment lines, spouse wording and links. A part can also be left out. Each email can still be edited in its preview before it goes out.

## Needs Number
- Contacts with no phone number. "Find today" builds a list to look up. Paste or import numbers; review before saving.

## Coaching
- Coaching has tabs: My Coach (what to practice this week, with a line to rehearse; last 7 days; your next appointment; your latest presentation; talking speed; your score week by week out of 10), Game film (a presentation moment by moment), Coach chat (ask the coach, or practice with a pretend client; New chat starts over, Stop practice ends a practice without a debrief), Library and Numbers. Admins also have Team.
- Library has three parts: What top sellers do (research and team cards), Slide by slide, and the Team Playbook. Objections and what to say are in Ask Spotter > Rebuttals (Library has an Open Rebuttals button).
- Questions about a client ("What's Maria's draft date?") are answered in Ask Spotter, from Coach chat or the transcript search.
- Numbers has Presentations, Calls (every transcribed call, from Dispatch or Quo) and Monday notes, your weekly coaching note.

## Training
- Training is for practice. Coaching shows how real calls and presentations went; Training is where a weak part gets worked on. Nothing in Training calls or texts a client. In Coaching, "Practice this in Training" opens the part to work on.
- Tabs: Practice, eApp (the practice eApp on its own) and, for the admin, managers and leads, Team.
- Warm-up: about 10 minutes before dialing. Say a script, answer one objection, take one short practice call. It changes every day.
- Phone roleplay: pick a call (booking, callback, no-show, referral, policyholder check-in) and a mood, press Dial, and talk out loud. Stop talking and the client answers. End call gives a score out of 10 and one thing to fix.
- Objection sprint: 60 seconds of objections, starting with the ones you lose on in your real calls. The clock stops while the client talks.
- Presentation run-through: all 12 parts out loud with a timer, as Quick (about 4 minutes), Full (about 20), or One part.
- Say this, not that: 8 situations about replacing coverage, health answers and what you can't promise. The company's own rules always come first.
- Live eApp: a made-up family and a budget. Decide standard or trial and which questionnaires, build Gold, Silver and Bronze, then write it in the practice eApp. Stopping before the writing is a quick round.
- The microphone works in Chrome, Edge and Safari; the browser asks to use it the first time. Without it, type instead. Nothing is recorded.
- AI practice has a daily limit for each agent and for the team, set by the admin on Training > Team. Say this, not that and Live eApp don't use it.
- New agent path: a manager or lead starts it on Training > Team. Practice steps check themselves off; a manager checks off the rest; only the admin signs someone off for live calls. The sign-off is a record. It does not turn the dialer on or off.
- The practice eApp is a copy for practice: nothing is sent, and nothing touches contacts, sales or results. Use made-up people only. It works best on a computer. Leaving the page keeps the practice sale open; reloading Dispatch goes back to its Welcome screen. Nothing on its first screen is required, though the real eApp still requires it.

## Ask Spotter
- Spotter answers underwriting questions (trial, decline, questionnaires, height and weight, medications) from the company's guides, and gives saved rebuttals for objections.
- Ask about any client by name ("What's Maria's draft date?", "Who is her doctor?", "What coverage did she pick?") and Spotter answers from that client's presentation and call transcripts and notes, with the exact words quoted. Agents can ask about their own clients; the admin about anyone's. Handy for questionnaires, follow-up emails and client questions. These answers come from what was said, never from the underwriting guides; "Ask the guides instead" switches.
- Pick a client so Spotter reads their notes and calls. Add up to 3 photos (pill bottles, forms) with the camera button.
- The Rebuttals tab lists every saved rebuttal by objection. The Cash value tab shows a client's guaranteed cash value, with "Show the client" for screen share.
- The Spotter tab on the right edge of every page opens Spotter in a side panel.
- If Spotter can't find it in the guides, the question goes to the admin.

## Calling setup and sound
- Profile menu > My headset picks your speaker and microphone. If callers can't hear you, check the microphone there and allow the microphone in the browser (the lock icon in the address bar).
- Profile menu > Incoming call ring picks the ring sound and lets you preview it.
- If calls show "Dispatch calling isn't connected", reload the page (Ctrl+R) and allow the microphone.

## Sign-in
- Sign in with your Google account, or with an email link for other email addresses. If Google says the app is unverified, choose Advanced > Go to Dispatch.
- New agents can sign up; the admin approves them.

## When something is wrong
- Try reloading the page first (Ctrl+R on Windows, Cmd+R on Mac).
- If it keeps happening, send a ticket from Help & ideas with what you clicked and a screenshot. The admin answers there and marks it Being worked on or Resolved.
`;
