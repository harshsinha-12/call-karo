begin;

alter table public.calls add column raw_webhook jsonb;

create function public.ingest_ended_call(payload jsonb, target_id uuid, metadata_candidate_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  sid text := payload ->> 'callkaro_call_sid';
  existing public.calls%rowtype;
  matched_candidate uuid;
  saved_id uuid;
begin
  if nullif(sid, '') is null then
    raise exception 'Call SID is required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(sid, 0));
  select * into existing from public.calls where callkaro_call_sid = sid for update;
  if not found and target_id is not null then
    select * into existing from public.calls
    where id = target_id and callkaro_call_sid is null and mode is not null
      and (metadata_candidate_id is null or candidate_id = metadata_candidate_id)
    for update;
  end if;

  if existing.status = 'ended' then
    return jsonb_build_object('id', existing.id, 'firstDelivery', false);
  end if;
  select id into matched_candidate from public.candidates where id = metadata_candidate_id;

  insert into public.calls (
    id, candidate_id, callkaro_call_sid, mode, status, created_at, ended_at, transcript,
    "recordingUrl", call_duration, hangup_reason, post_call, raw_post_call, raw_webhook
  ) values (
    coalesce(existing.id, gen_random_uuid()), coalesce(existing.candidate_id, matched_candidate),
    sid, existing.mode, 'ended', coalesce(existing.created_at, now()), now(), payload ->> 'transcript',
    payload ->> 'recordingUrl', (payload ->> 'call_duration')::double precision, payload ->> 'hangup_reason',
    payload -> 'post_call', payload -> 'raw_post_call', payload -> 'raw_webhook'
  )
  on conflict (id) do update set
    candidate_id = excluded.candidate_id, callkaro_call_sid = excluded.callkaro_call_sid, status = excluded.status,
    ended_at = excluded.ended_at, transcript = excluded.transcript, "recordingUrl" = excluded."recordingUrl",
    call_duration = excluded.call_duration, hangup_reason = excluded.hangup_reason, post_call = excluded.post_call,
    raw_post_call = excluded.raw_post_call, raw_webhook = excluded.raw_webhook
  returning id into saved_id;
  return jsonb_build_object('id', saved_id, 'firstDelivery', true);
end;
$$;

create or replace function public.settle_outbound_call(target_id uuid, provider_sid text, new_status text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  current_call public.calls%rowtype;
  early_call public.calls%rowtype;
begin
  if new_status not in ('queued', 'failed') then
    raise exception 'Invalid outbound status';
  end if;

  if provider_sid is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(provider_sid, 0));
  end if;
  select * into strict current_call from public.calls where id = target_id for update;
  if current_call.status <> 'pending' then
    return current_call.status;
  end if;

  select * into early_call from public.calls where callkaro_call_sid = provider_sid and id <> target_id for update;
  if found then
    if early_call.mode is not null or early_call.status <> 'ended' then
      raise exception 'Call SID belongs to another outbound call';
    end if;
    delete from public.calls where id = early_call.id;
    update public.calls set
      callkaro_call_sid = provider_sid, status = 'ended', ended_at = early_call.ended_at,
      transcript = early_call.transcript, "recordingUrl" = early_call."recordingUrl",
      call_duration = early_call.call_duration, hangup_reason = early_call.hangup_reason,
      post_call = early_call.post_call, raw_post_call = early_call.raw_post_call, raw_webhook = early_call.raw_webhook,
      judge = early_call.judge, judge_error = early_call.judge_error
    where id = target_id;
    return 'ended';
  end if;

  update public.calls set callkaro_call_sid = provider_sid, status = new_status where id = target_id;
  return new_status;
end;
$$;

revoke all on function public.ingest_ended_call(jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function public.ingest_ended_call(jsonb, uuid, uuid) to service_role;

commit;
