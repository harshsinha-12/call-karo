begin;

alter table public.candidates add column self_test boolean not null default false;
create index candidates_applicant_phone on public.candidates (phone) where not self_test;

alter table public.calls
  add column test_destination text check (test_destination ~ '^\+[1-9][0-9]{1,14}$'),
  add column test_consent boolean,
  add column test_consent_at timestamptz,
  add constraint calls_test_consent_check check (
    (test_consent is null and test_consent_at is null and test_destination is null)
    or (mode is not distinct from 'test' and test_consent is true and test_consent_at is not null and test_destination is not null)
  );
create index calls_test_destination_recent on public.calls (test_destination, created_at)
  where mode = 'test' and test_destination is not null;
create index calls_test_recent on public.calls (created_at) where mode = 'test';

create view public.screening_profiles with (security_invoker = true) as
select c.*,
  summaries.by_mode -> 'live' as "latestCall",
  case when e.candidate_id is null then null else jsonb_build_object(
    'score', e.priority_score, 'reasons', e.priority_reasons
  ) end as priority,
  summaries.by_mode -> 'test' as "latestTestCall"
from public.candidates c
left join lateral (
  select jsonb_object_agg(mode, jsonb_build_object(
    'id', latest.id,
    'mode', latest.mode,
    'status', latest.status,
    'created_at', latest.created_at,
    'outcome', latest.post_call -> 'call_outcome',
    'technical_score', latest.post_call -> 'technical_score',
    'judge_score', latest.judge -> 'technical_score',
    'recommendation', latest.post_call -> 'recommendation',
    'needs_review', coalesce(latest.judge ->> 'agreement' = 'needs_review', false)
  )) as by_mode
  from (
    select distinct on (mode) id, mode, status, created_at, post_call, judge
    from public.calls
    where candidate_id = c.id and mode in ('live', 'test') and (mode = 'test' or not c.self_test)
    order by mode, created_at desc, id desc
  ) latest
) summaries on true
left join public.verified_enrichments e on e.candidate_id = c.id and not c.self_test;

-- Preserve the existing view shape and keep test profiles hidden from older deployments.
create or replace view public.candidate_summaries with (security_invoker = true) as
select id, name, college, graduation_year, city, phone, github_url, linkedin_url, created_at,
  "latestCall", priority, "latestTestCall"
from public.screening_profiles where not self_test;

revoke all on public.screening_profiles from public, anon, authenticated;
grant select on public.screening_profiles to service_role;

-- Serialize new applicant phone assignments against test reservations.
create function public.lock_applicant_phone_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.self_test then
    perform pg_catalog.pg_advisory_xact_lock(562731, 5);
  end if;
  return new;
end;
$$;

create trigger lock_applicant_phone_change
before insert or update of phone, self_test on public.candidates
for each row execute function public.lock_applicant_phone_change();

create function public.begin_test_call(
  target_id uuid, request_key text, expected_phone text, test_number text, consent boolean, daily_cap integer
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  existing public.calls%rowtype;
  profile public.candidates%rowtype;
  attempted timestamptz;
  day_start timestamptz;
begin
  if consent is distinct from true or test_number is null or daily_cap is null or daily_cap < 0 then
    raise exception 'Invalid test call reservation';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('outbound:' || target_id::text || ':test', 0)
  );

  if request_key is not null then
    select * into existing from public.calls
    where candidate_id = target_id and mode = 'test' and outbound_idempotency_key = request_key;
  else
    select * into existing from public.calls
    where candidate_id = target_id and mode = 'test' and outbound_idempotency_key is null
      and (test_destination is null or test_destination = test_number)
      and (status in ('pending', 'queued') or
        (status = 'ended' and coalesce(ended_at, created_at) >= now() - interval '60 seconds'))
    order by created_at desc, id desc limit 1;
  end if;

  if found then
    return jsonb_build_object('kind', 'reused', 'callId', existing.id, 'status', existing.status);
  end if;

  select * into profile from public.candidates where id = target_id for update;
  if not found or profile.phone is distinct from expected_phone then
    return jsonb_build_object('kind', 'candidate_phone_changed');
  end if;
  if profile.self_test and profile.phone is distinct from test_number then
    return jsonb_build_object('kind', 'test_destination_changed');
  end if;

  -- Conflicts and quotas are evaluated under the same lock as the insert.
  perform pg_catalog.pg_advisory_xact_lock(562731, 5);
  if exists (select 1 from public.candidates where phone = test_number and not self_test) then
    return jsonb_build_object('kind', 'test_destination_conflict');
  end if;

  attempted := clock_timestamp();
  day_start := date_trunc('day', attempted at time zone 'UTC') at time zone 'UTC';
  if (select count(*) from public.calls where mode = 'test' and test_destination = test_number
      and created_at > attempted - interval '24 hours') >= 3 then
    return jsonb_build_object('kind', 'test_destination_limit');
  end if;
  if (select count(*) from public.calls where mode = 'test' and created_at >= day_start) >= daily_cap then
    return jsonb_build_object('kind', 'test_daily_limit');
  end if;
  if not public.take_call_rate_slot(target_id) then
    return jsonb_build_object('kind', 'rate_limited');
  end if;

  insert into public.calls (
    candidate_id, mode, status, created_at, outbound_idempotency_key, test_destination, test_consent, test_consent_at
  )
  values (target_id, 'test', 'pending', attempted, request_key, test_number, true, attempted)
  returning * into existing;
  return jsonb_build_object('kind', 'created', 'callId', existing.id, 'status', existing.status);
end;
$$;

revoke all on function public.lock_applicant_phone_change(),
  public.begin_test_call(uuid, text, text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.lock_applicant_phone_change(),
  public.begin_test_call(uuid, text, text, text, boolean, integer) to service_role;

commit;
