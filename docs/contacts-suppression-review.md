# Contacts review · release on hold

Only after George explicitly approves, outside calling hours, apply the migration first. Confirm registry population against the current distinct eligible numbers, service access, RLS and sync trigger before deploying. Any other change is proposed.

Use a disposable staging Supabase project with synthetic data and provider test doubles. Never point a preview at production. Apply 20261221220000_dispatch_suppression.sql before enabling outreach. Missing registry access blocks live verification. Confirm kv has RLS enabled and people roles are trusted. The migration only reads existing contact slices. History timestamps reflect ingestion time. Repeated identical phone, agent, channel and reason combinations collapse to one entry. There is no automatic expiry or START reset.

## Acceptance checks

- Mark a number Do Not Call. Sign in as another agent with the same number formatted differently. Verify the dialer, native links, manual calls, automated reminders and provider sends refuse the number. Check a queued call immediately before connection.
- Test inbound STOP on each configured carrier with valid signatures. Verify new imports and transfers reject matches on primary, backup and spouse numbers. Only the restricted destination is blocked for outbound communication. A nonmatching household number is independent.
- Verify George can open Library and search suppression history. Verify agents cannot read the registry or Library directly, including by API. Agents can check destination eligibility.
- Test declines, resting contacts, aged records, transfers and protected appointments separately. Verify the original sales and call history remains intact.
- Switch lists and decks, select overview cards and review filters, open a record and check compact navigation, density and optional columns in both themes. Activity is scoped to contacts currently in that deck and list.
- Simulate a registry-only outage. Voice must proceed with a warning after at most about 1.5 seconds. Verify one lookup per call. Texts and imports still require verification. Confirm known DNC matches remain blocked when available.
- Only STOP, STOPALL, UNSUBSCRIBE or a carrier opt-out flag should block. Test unflagged cancel, end and quit. Verify George alone can remove one mistaken source, concurrent newer entries survive, and a new opt-out reactivates it.
- Verify Hardcards stay assigned, Hung up stays workable, eight dials rotate to backup, and Not interested becomes Aged with history and becomes assignable on day 75. Verify ten-minute sweeps and no sweep on tab changes.

Dispatch cannot prevent calls made independently outside the app or recall messages already accepted by a carrier. This registry covers internal opt-outs and does not replace external compliance checks. Roll back app changes only with outreach paused and preserve the registry.
