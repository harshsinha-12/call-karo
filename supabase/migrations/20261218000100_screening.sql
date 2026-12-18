begin;

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  name text,
  college text,
  graduation_year integer check (graduation_year between 1900 and 2200),
  city text,
  phone text not null check (phone ~ '^\+[1-9][0-9]{1,14}$'),
  github_url text,
  linkedin_url text,
  created_at timestamptz not null default now()
);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references public.candidates(id) on delete set null,
  callkaro_call_sid text unique,
  mode text check (mode in ('test', 'live')),
  status text not null check (status in ('pending', 'queued', 'ended', 'failed')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  transcript text,
  "recordingUrl" text,
  call_duration double precision check (call_duration >= 0),
  hangup_reason text,
  post_call jsonb,
  raw_post_call jsonb,
  judge jsonb,
  judge_error text
);

create index calls_candidate_history on public.calls (candidate_id, created_at desc, id desc);

create table public.enrichments (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  enriched_at timestamptz not null default now(),
  github jsonb,
  linkedin jsonb,
  suggested jsonb not null,
  priority_score integer not null check (priority_score between 0 and 100),
  priority_reasons jsonb not null
);

alter table public.candidates enable row level security;
alter table public.calls enable row level security;
alter table public.enrichments enable row level security;

create view public.candidate_summaries with (security_invoker = true) as
select c.*,
  case when latest.id is null then null else jsonb_build_object(
    'id', latest.id,
    'status', latest.status,
    'created_at', latest.created_at,
    'outcome', latest.post_call -> 'call_outcome',
    'technical_score', latest.post_call -> 'technical_score',
    'judge_score', latest.judge -> 'technical_score',
    'recommendation', latest.post_call -> 'recommendation',
    'needs_review', coalesce(latest.judge ->> 'agreement' = 'needs_review', false)
  ) end as "latestCall",
  case when e.candidate_id is null then null else jsonb_build_object(
    'score', e.priority_score, 'reasons', e.priority_reasons
  ) end as priority
from public.candidates c
left join lateral (
  select id, status, created_at, post_call, judge from public.calls
  where candidate_id = c.id
  order by created_at desc, id desc limit 1
) latest on true
left join public.enrichments e on e.candidate_id = c.id;

revoke all on public.candidates, public.calls, public.enrichments, public.candidate_summaries
  from public, anon, authenticated;
grant select, insert, update, delete on public.candidates, public.calls, public.enrichments to service_role;
grant select on public.candidate_summaries to service_role;

commit;
