-- AI Calibration: George's private judgments of what the AI said about his calls. NOT APPLIED. Needs George's approval.
-- Only the server route may open these tables. No signed-in person can, whatever their role.
-- Rows hold fingerprints, line numbers and answers. Never words from a call, names or phone numbers.
begin;
create table public.calibration_predictions(
  id uuid primary key default gen_random_uuid(),
  call text not null check(call ~ '^[0-9a-f]{32}$'),       -- fingerprint of the phone call's id
  household text not null check(household ~ '^[0-9a-f]{32}$'), -- fingerprint of the client's number
  source jsonb not null,                                    -- where the transcript and booking are: {id,booked,index}
  rev text not null,                                        -- fingerprint of the exact lines the line numbers point into
  version text not null,                                    -- fingerprint of the model, instructions and evidence rules
  answers jsonb not null,                                   -- {behavior:{state,turns}}
  created_at timestamptz not null default now(),
  unique(call,rev,version)
);
create table public.calibration_batches(
  id uuid primary key default gen_random_uuid(),
  mode text not null check(mode in ('blind','assisted')),
  behaviors text[] not null check(cardinality(behaviors)>0),
  created_at timestamptz not null default now()
);
create table public.calibration_calls(
  batch uuid not null references public.calibration_batches on delete cascade,
  call text not null unique,                                -- a call is judged once, even if two batches start together
  household text not null unique,                           -- and so is a person, whichever of their calls came up
  prediction uuid not null references public.calibration_predictions on delete cascade,
  place integer not null,
  primary key(batch,call)
);
create table public.calibration_reviews(
  id uuid primary key default gen_random_uuid(),
  batch uuid not null,
  call text not null,
  behavior text not null,
  definition text not null,                                 -- fingerprint of the wording that was judged
  answer text not null check(answer in ('yes','no','unsure','insufficient','na')),
  turns integer[] not null default '{}',
  first boolean not null,                                   -- the locked answer. Later answers are new rows
  why text,
  reviewer text not null,
  created_at timestamptz not null default now(),
  foreign key(batch,call) references public.calibration_calls(batch,call) on delete cascade
);
create unique index calibration_first_answer on public.calibration_reviews(batch,call,behavior) where first;
create index calibration_reviews_call on public.calibration_reviews(batch,call);
create index calibration_calls_prediction on public.calibration_calls(prediction);
create table public.calibration_notes(
  id uuid primary key default gen_random_uuid(),
  batch uuid not null,
  call text not null,
  behavior text not null,
  note text not null check(length(note)<=300),
  created_at timestamptz not null default now(),            -- removed after 12 months
  foreign key(batch,call) references public.calibration_calls(batch,call) on delete cascade
);
create index calibration_notes_age on public.calibration_notes(created_at);
create index calibration_notes_call on public.calibration_notes(batch,call);
do $$ declare t text; begin
  foreach t in array array['predictions','batches','calls','reviews','notes'] loop
    execute format('alter table public.calibration_%s enable row level security',t);
    execute format('revoke all on table public.calibration_%s from public,anon,authenticated,service_role',t);
    execute format('grant select,insert,delete on table public.calibration_%s to service_role',t);   -- no update: nothing is ever overwritten
  end loop;
end $$;
commit;
