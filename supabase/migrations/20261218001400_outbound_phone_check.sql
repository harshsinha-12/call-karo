begin;

create function public.begin_outbound_call(
  target_id uuid, call_mode text, request_key text, expected_phone text, test_number text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  existing public.calls%rowtype;
  current_phone text;
begin
  if call_mode is null or call_mode not in ('test', 'live') then
    raise exception 'Invalid outbound mode';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('outbound:' || target_id::text || ':' || call_mode, 0)
  );

  if request_key is not null then
    select * into existing from public.calls
    where candidate_id = target_id and mode = call_mode and outbound_idempotency_key = request_key;
  else
    select * into existing from public.calls
    where candidate_id = target_id and mode = call_mode and outbound_idempotency_key is null
      and (status in ('pending', 'queued') or
        (status = 'ended' and coalesce(ended_at, created_at) >= now() - interval '60 seconds'))
    order by created_at desc, id desc limit 1;
  end if;

  if found then
    return jsonb_build_object('kind', 'reused', 'callId', existing.id, 'status', existing.status);
  end if;
  -- Serialize against candidate edits before reserving a slot or inserting a new row.
  select phone into current_phone from public.candidates where id = target_id for update;
  if not found or current_phone is distinct from expected_phone then
    return jsonb_build_object('kind', 'candidate_phone_changed');
  end if;
  if call_mode = 'test' and current_phone = test_number then
    return jsonb_build_object('kind', 'test_destination_conflict');
  end if;

  if not public.take_call_rate_slot(target_id) then
    return jsonb_build_object('kind', 'rate_limited');
  end if;

  insert into public.calls (candidate_id, mode, status, outbound_idempotency_key)
  values (target_id, call_mode, 'pending', request_key)
  returning * into existing;
  return jsonb_build_object('kind', 'created', 'callId', existing.id, 'status', existing.status);
end;
$$;

revoke all on function public.begin_outbound_call(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.begin_outbound_call(uuid, text, text, text, text) to service_role;

commit;
