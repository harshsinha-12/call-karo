begin;

-- Keep the version by provider SID so a webhook-first row can move to the outbound ID.
create table public.call_judge_attempts (
  call_key text primary key,
  attempted_at timestamptz not null
);
alter table public.call_judge_attempts enable row level security;
revoke all on public.call_judge_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.call_judge_attempts to service_role;

create function public.save_call_judge(
  target_id uuid, provider_sid text, attempted_at timestamptz, result jsonb, error_message text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  version_key text := case when provider_sid is null then 'id:' || target_id::text else 'sid:' || provider_sid end;
begin
  if provider_sid is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(provider_sid, 0));
  end if;
  insert into public.call_judge_attempts as attempts (call_key, attempted_at)
  values (version_key, attempted_at)
  on conflict (call_key) do update set attempted_at = excluded.attempted_at
  where attempts.attempted_at <= excluded.attempted_at;

  if found then
    update public.calls set judge = coalesce(result, judge), judge_error = error_message
    where (provider_sid is not null and callkaro_call_sid = provider_sid)
      or (provider_sid is null and id = target_id);
    if not found then raise exception 'Call for judgment not found'; end if;
  end if;
end;
$$;

revoke all on function public.save_call_judge(uuid, text, timestamptz, jsonb, text) from public, anon, authenticated;
grant execute on function public.save_call_judge(uuid, text, timestamptz, jsonb, text) to service_role;

commit;
