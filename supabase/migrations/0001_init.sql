-- The Monday List: schema.
-- Multi-tenant: every row carries agency_id, and row level security (RLS) scopes every query to the
-- agency named in the request (header x-agency-id, set on the server). One agency can never read or
-- write another agency's rows, even through a bug in the app, because Postgres enforces it.

-- The agency for the current request. In this no-login pilot the server sets it; with logins it would
-- come from the signed-in user's JWT claim instead, and the policies below would not change.
create or replace function public.request_agency_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-agency-id', '')::uuid
$$;

create or replace function public.request_actor() returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-actor', '')
$$;

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  term_start date not null,
  created_at timestamptz not null default now()
);

create table public.protected_clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null,
  last_fee_date date not null, -- off limits for 12 months after this
  unique (agency_id, name)
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null,
  ats text not null check (ats in ('greenhouse', 'lever', 'ashby', 'workable', 'none')),
  ats_token text not null,
  industry text not null default 'other',
  stage text not null default 'unknown',
  headcount int,
  city text,
  country text,
  website text,
  seed_note text,
  active boolean not null default true,
  last_pull_at timestamptz,
  last_pull_status text,
  created_at timestamptz not null default now(),
  unique (agency_id, ats, ats_token)
);

create table public.postings (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  ats text not null,
  ats_job_id text not null,
  title text not null,
  title_norm text not null,
  location text,
  url text,
  department text,
  snippet text not null default '',
  manager_hint text,
  posted_at date,        -- latest publish date the board reports
  first_posted_at date,  -- earliest publish date ever seen (kept when a board republishes)
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  closed_at timestamptz,
  reopened_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed')),
  function text,
  level text,
  placeable boolean,
  classify_method text,
  classify_reason text,
  classify_hash text,    -- hash of exactly what the model saw: unchanged hash, no second model call
  classify_model text,
  classified_at timestamptz,
  unique (agency_id, ats, ats_job_id) -- a re-run updates the row, never inserts a duplicate
);
create index postings_company_idx on public.postings (agency_id, company_id, status);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  trigger text not null default 'manual',
  week_of date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'done', 'partial', 'failed')),
  stats jsonb not null default '{}'::jsonb,
  error text
);

create table public.llm_calls (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  run_id uuid references public.runs(id) on delete set null,
  purpose text not null,
  model text not null,
  items int not null,
  input_tokens int not null,
  output_tokens int not null,
  cost_usd numeric(12, 6) not null,
  created_at timestamptz not null default now()
);

create table public.signals (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  week_of date not null,
  type text not null check (type in ('open_role', 'repost', 'volume')),
  detail text not null,
  signal_date date,
  source_url text,
  detected_at timestamptz not null default now()
);
create index signals_week_idx on public.signals (agency_id, week_of);

-- Every company's list for the week: open role, other signal or no signal.
create table public.company_weeks (
  agency_id uuid not null references public.agencies(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  week_of date not null,
  list text not null check (list in ('open_role', 'other_signal', 'no_signal')),
  icp_fit boolean not null,
  icp_notes text[] not null default '{}',
  protected_until date,
  score numeric,
  signal_summary text,
  signal_date date,
  updated_at timestamptz not null default now(),
  primary key (agency_id, company_id, week_of)
);

-- The top 20 for the week, with contact and message, reviewed on the page.
create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  week_of date not null,
  list text not null,
  rank int,
  in_top boolean not null default true,
  score numeric,
  score_reason text,
  signal_summary text,
  signal_date date,
  source_url text,
  contact_name text,
  contact_title text,
  contact_reason text,
  contact_source text,
  channel text not null default 'linkedin_note',
  check_first text[] not null default '{}',
  draft_message text not null,   -- what the latest run generated
  status text not null default 'pending' check (status in ('pending', 'approved', 'sent_back', 'rewritten')),
  final_message text,            -- approved or rewritten text: owned by the reviewer, never by a run
  approved_message text,         -- snapshot taken at approval
  changed_since_approval boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agency_id, company_id, week_of)
);

-- Append-only record of who did what, and when. No login: decided_by is the name typed on the page.
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  review_item_id uuid not null references public.review_items(id) on delete cascade,
  action text not null check (action in ('approve', 'send_back', 'rewrite')),
  comment text,
  new_message text,
  message_at_decision text not null,
  decided_by text not null check (length(btrim(decided_by)) between 1 and 80),
  decided_at timestamptz not null default now()
);
create index decisions_item_idx on public.decisions (review_item_id, decided_at);

-- Safety net in the database itself: a weekly run can refresh rank, signal and draft, but it can never
-- change what the reviewer decided (status, approved text, rewritten text).
create or replace function public.guard_review_items() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.request_actor() = 'run' and (
       new.status is distinct from old.status
    or new.final_message is distinct from old.final_message
    or new.approved_message is distinct from old.approved_message) then
    raise exception 'A run may not change a reviewer decision on review item %', old.id;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger review_items_guard before update on public.review_items
  for each row execute function public.guard_review_items();

-- Bulk-apply model results in one call (runs as the caller, so RLS still applies).
create or replace function public.apply_classifications(items jsonb) returns int
language sql security invoker set search_path = '' as $$
  with x as (
    select * from jsonb_to_recordset(items) as r(
      id uuid, function text, level text, placeable boolean,
      classify_method text, classify_reason text, classify_hash text, classify_model text)
  ), u as (
    update public.postings p set
      function = x.function, level = x.level, placeable = x.placeable,
      classify_method = x.classify_method, classify_reason = x.classify_reason,
      classify_hash = x.classify_hash, classify_model = x.classify_model, classified_at = now()
    from x where p.id = x.id
    returning 1
  )
  select count(*)::int from u
$$;

-- Row level security on every table.
do $$
declare t text;
begin
  foreach t in array array['protected_clients', 'companies', 'postings', 'runs', 'llm_calls', 'signals', 'company_weeks', 'review_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy agency_rows on public.%I for all to anon, authenticated using (agency_id = public.request_agency_id()) with check (agency_id = public.request_agency_id())', t);
  end loop;
end $$;

alter table public.agencies enable row level security;
create policy agency_self on public.agencies for select to anon, authenticated using (id = public.request_agency_id());

alter table public.decisions enable row level security;
create policy decisions_read on public.decisions for select to anon, authenticated using (agency_id = public.request_agency_id());
create policy decisions_write on public.decisions for insert to anon, authenticated with check (agency_id = public.request_agency_id());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
revoke update, delete on public.decisions from anon, authenticated;
revoke insert, update, delete on public.agencies from anon, authenticated;
grant execute on function public.apply_classifications(jsonb) to anon, authenticated;
