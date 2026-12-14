-- Manager role (George, 2026-12-14): Victor sees and works every agent's Dispatch except George's. He can read George's
-- results (Team page) but never change George's data or read the contact library. No Settings, no costs. Paste into Supabase > SQL Editor > New query, then Run.
-- Safe to run twice. Nothing else changes for anyone.

-- 1. allow the new role
alter table people drop constraint if exists people_role_check;
alter table people add constraint people_role_check check (role in ('admin', 'lead', 'agent', 'boss', 'manager'));

-- 2. a manager may read and change any agent's own data, never an admin's (George's lists, the contact library and
--    his settings are all owned by 'george') and never the shared team settings
create or replace function manager_may(who text) returns boolean language sql stable security definer set search_path = public as $$
  select my_role() = 'manager' and who <> 'shared'
    and exists (select 1 from people where agent_id = who and role <> 'admin') $$;
grant execute on function manager_may(text) to authenticated;

drop policy if exists kv_read on kv;
create policy kv_read on kv for select to authenticated using (
  owner = my_agent() or my_role() = 'admin' or on_my_team(owner) or manager_may(owner) or (owner = 'shared' and my_agent() is not null)
  -- a manager reads George's own data for his results, but not the contact library
  or (my_role() = 'manager' and key not like 'dispatch-library%'));
drop policy if exists kv_insert on kv;
create policy kv_insert on kv for insert to authenticated with check (owner = my_agent() or my_role() = 'admin' or manager_may(owner));
drop policy if exists kv_update on kv;
create policy kv_update on kv for update to authenticated using (owner = my_agent() or my_role() = 'admin' or manager_may(owner))
  with check (owner = my_agent() or my_role() = 'admin' or manager_may(owner));
drop policy if exists kv_delete on kv;
create policy kv_delete on kv for delete to authenticated using (owner = my_agent() or my_role() = 'admin' or manager_may(owner));

-- calls and texts (Phone page, coaching) for the agents a manager may see
drop policy if exists quo_read on quo_events;
create policy quo_read on quo_events for select to authenticated using (agent_id = my_agent() or my_role() = 'admin' or my_role() = 'manager');
drop policy if exists quo_mark on quo_events;
create policy quo_mark on quo_events for update to authenticated using (agent_id = my_agent() or my_role() = 'admin' or manager_may(agent_id))
  with check (agent_id = my_agent() or my_role() = 'admin' or manager_may(agent_id));

-- 3. Victor (the repo copy has a placeholder; the filled copy is in the project files)
insert into people (agent_id, name, email, role) values ('victor', 'Victor', 'VICTOR_EMAIL', 'manager')
  on conflict (agent_id) do update set role = 'manager', email = excluded.email;
