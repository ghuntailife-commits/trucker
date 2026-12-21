-- Apply in isolated staging first. Existing contact records are read only.
begin;
create table if not exists public.dispatch_suppression (
 id bigint generated always as identity primary key,
 phone text not null check(phone ~ '^[0-9]{10}$'),
 agent text not null, source text not null, reason text not null,
 contact_name text not null default '', recorded_at timestamptz not null default now(),
 released_at timestamptz, released_by text,
 unique(phone,agent,source,reason)
);
alter table public.dispatch_suppression enable row level security;
revoke all on public.dispatch_suppression from public,anon,authenticated;
-- Retain corrections so re-saving an old contact slice cannot revive that same row.
-- A fresh explicit opt-out upserts the source and clears its correction.
grant select,insert,update on public.dispatch_suppression to service_role;
drop policy if exists dispatch_library_admin on public.kv;
create policy dispatch_library_admin on public.kv as restrictive for all to authenticated,anon
 using (key <> 'dispatch-library-v1' or exists
  (select 1 from public.people p where p.agent_id='george' and p.role='admin'
   and lower(p.email)=lower(auth.jwt()->>'email')));

create or replace function public.dispatch_collect_dnc(k text,payload jsonb)
returns void language sql security definer set search_path='' as $$
 insert into public.dispatch_suppression(phone,agent,source,reason,contact_name)
 select distinct right(n,10),case when k like 'dispatch-agent-%' then substr(k,16) else 'library' end,
 'Contact history','Do not call',left(concat_ws(' ',c->>'first',c->>'last'),140)
 from jsonb_array_elements(case when jsonb_typeof(payload)='array' then payload else '[]'::jsonb end) c
 cross join lateral (select regexp_replace(coalesce(nullif(c->>'phone',''),c->>'backup',''),'[^0-9]','','g') n) t
 where n ~ '^1?[0-9]{10}$' and (upper(trim(c->>'tag')) like 'EXPLICITLY ASKED%'
 or upper(trim(c#>>'{history,tag}')) like 'EXPLICITLY ASKED%'
 or c->>'restriction'='Do not call'
 or (c->>'status'='Do Not Call' and coalesce(upper(trim(c->>'tag')),'') not like 'GIVEN TO ANOTHER AGENT%'))
 on conflict do nothing;
$$;
revoke all on function public.dispatch_collect_dnc(text,jsonb) from public,anon,authenticated;
create or replace function public.dispatch_sync_dnc()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.dispatch_collect_dnc(new.key,new.value::jsonb);
 return new;
end $$;
revoke all on function public.dispatch_sync_dnc() from public,anon,authenticated;
drop trigger if exists dispatch_sync_dnc on public.kv;
create trigger dispatch_sync_dnc after insert or update of value on public.kv for each row
 when (new.part like 'c:%' and (new.key like 'dispatch-agent-%' or new.key='dispatch-library-v1'))
 execute function public.dispatch_sync_dnc();
select public.dispatch_collect_dnc(key,value::jsonb) from public.kv
 where part like 'c:%' and (key like 'dispatch-agent-%' or key='dispatch-library-v1');
commit;
