-- Private storage. Only the authenticated server route may access this table.
begin;
create table public.coaching_assignments(
  id uuid primary key,
  agent text not null,
  author text not null,
  plan jsonb not null,
  version integer not null default 1,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index coaching_one_open on public.coaching_assignments(agent) where not closed;
alter table public.coaching_assignments enable row level security;
revoke all on table public.coaching_assignments from anon, authenticated, public;
grant select,insert,update on table public.coaching_assignments to service_role;
commit;
