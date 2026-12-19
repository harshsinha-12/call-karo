begin;

create function public.reserve_judge_attempt(target_key text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  attempted timestamptz;
  previous_attempt timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 3);
  attempted := clock_timestamp();
  select attempted_at into previous_attempt
  from public.judge_cooldowns where call_key = target_key;
  if previous_attempt > attempted - interval '1 minute' then
    return jsonb_build_object(
      'status', 'cooldown',
      'retry_after_seconds', ceil(extract(epoch from (previous_attempt + interval '1 minute' - attempted)))::integer
    );
  end if;

  delete from public.judge_cooldowns where attempted_at <= attempted - interval '1 minute';
  insert into public.judge_cooldowns (call_key, attempted_at) values (target_key, attempted)
  on conflict (call_key) do update set attempted_at = excluded.attempted_at;
  return jsonb_build_object('status', 'reserved');
end;
$$;

-- Keep the existing RPC signature and result shape for in-flight deployments.
create or replace function public.reserve_judge_attempt(target_key text, daily_cap integer)
returns text
language sql
set search_path = ''
as $$
  select public.reserve_judge_attempt(target_key) ->> 'status';
$$;

revoke all on function public.reserve_judge_attempt(text) from public, anon, authenticated;
grant execute on function public.reserve_judge_attempt(text) to service_role;

commit;
