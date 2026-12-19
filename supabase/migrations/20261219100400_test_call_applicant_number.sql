begin;

-- A test call may ring a number that is also saved on a live applicant. Results are matched by
-- call SID and app_call_id, never by phone. Everything else in begin_test_call is unchanged,
-- and create or replace keeps its existing grants.
create or replace function public.begin_test_call(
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

  -- The global daily cap is counted under the same lock as the insert.
  perform pg_catalog.pg_advisory_xact_lock(562731, 5);

  attempted := clock_timestamp();
  day_start := date_trunc('day', attempted at time zone 'UTC') at time zone 'UTC';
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

commit;
