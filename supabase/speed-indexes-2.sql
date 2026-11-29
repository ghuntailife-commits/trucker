-- Dispatch speed pass, 2026-11-28 night (after Supabase's Disk IO warning).
-- Safe to run more than once. It only adds indexes and one read-only size function; no data changes.
-- Supabase > SQL Editor > New query > paste all of this > Run.

-- from the earlier file (skipped if you already ran it)
create index if not exists quo_events_type_at  on quo_events (type, at desc);
create index if not exists quo_events_phone_at on quo_events (phone, at desc);

-- the check every screen makes every few seconds: "anything new for me?"
create index if not exists quo_events_unapplied on quo_events (agent_id, at) where applied = false;
-- incoming-call card (call.ringing for one agent in the last minute) and the Phone tab
create index if not exists quo_events_agent_type_at on quo_events (agent_id, type, at desc);
-- "did this call already end?"
create index if not exists quo_events_call_type on quo_events (call_id, type);
-- shared lists read by key (team board, feed, profiles, texts)
create index if not exists kv_key on kv (key);

-- database size for the System status page (read only)
create or replace function dispatch_db_size() returns bigint language sql security definer stable as $$ select pg_database_size(current_database()) $$;

analyze quo_events;
analyze kv;
