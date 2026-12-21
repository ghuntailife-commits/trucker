# B · Suppression review · release on hold

Only after George explicitly approves, outside calling hours, apply the migration first. Confirm registry population against the current distinct eligible numbers, service access, RLS and sync trigger before deploying. Any other change is proposed.

## Scope and dependencies

Main is the base. No ownership, tag, retry or sweep changes are part of B. Claude owns the DNC check queue and clearance workflow. Before release, test the two branches together. Confirm a mistaken-number clearance removes only the intended voice restriction and never overrides a separate SMS STOP. A held contact must remain unavailable until the owner clears it.

**Proposed implementation** · On first setup, pin the unique admin in dispatch_registry_owner. Confirm the sole admin is George before migration. Ambiguous setup aborts the transaction. Verify a second admin cannot read the Library or correct an entry. A correction retires a single source and keeps the audit fields. A newer opt-out reactivates it. A native phone link has no provider webhook, so the handoff calls the server once. Imports, transfers and texts require successful verification.

Use a disposable staging Supabase project with synthetic data and provider test doubles. Never point a preview at production. Apply 20261221220000_dispatch_suppression.sql before enabling outreach. Missing registry access blocks live verification. Confirm kv has RLS enabled and people roles are trusted. The migration only reads existing contact slices. History timestamps reflect ingestion time. Repeated identical phone, agent, channel and reason combinations collapse to one entry. There is no automatic expiry or START reset.

## Acceptance checks

- Mark a number Do Not Call. Sign in as another agent with the same number formatted differently. Verify the dialer, native links, manual calls, automated reminders and provider sends refuse the number. Check a queued call immediately before connection.
- Test inbound STOP on each configured carrier with valid signatures. Verify new imports and transfers reject matches on primary, backup and spouse numbers. Only the restricted destination is blocked for outbound communication. A nonmatching household number is independent.
- Verify George can open Library and search suppression history. Verify agents cannot read the registry or Library directly, including by API. Agents can check destination eligibility.
- Simulate a registry-only outage. Voice must proceed with a warning after at most about 1.5 seconds. Verify one lookup per call. Texts and imports still require verification. Confirm known DNC matches remain blocked when available.
- Only STOP, STOPALL, UNSUBSCRIBE or a carrier opt-out flag should block. Test unflagged cancel, end and quit. Verify George alone can remove one mistaken source, concurrent newer entries survive, and a new opt-out reactivates it.

Dispatch cannot prevent calls made independently outside the app or recall messages already accepted by a carrier. This registry covers internal opt-outs and does not replace external compliance checks. Roll back app changes only with outreach paused and preserve the registry.
