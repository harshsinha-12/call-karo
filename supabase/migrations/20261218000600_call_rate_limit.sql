begin;

create table public.call_rate_limits (
  scope text primary key,
  window_start bigint not null,
  attempts integer not null check (attempts > 0)
);

alter table public.call_rate_limits enable row level security;
revoke all on public.call_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.call_rate_limits to service_role;

create function public.take_call_rate_slot(target_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  epoch_minute bigint := floor(extract(epoch from clock_timestamp()) / 60);
  candidate_scope text := 'candidate:' || target_id::text;
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 2);
  if exists (
    select 1 from public.call_rate_limits
    where window_start = epoch_minute
      and ((scope = 'global' and attempts >= 12) or (scope = candidate_scope and attempts >= 2))
  ) then
    return false;
  end if;

  insert into public.call_rate_limits as limits (scope, window_start, attempts)
  values ('global', epoch_minute, 1), (candidate_scope, epoch_minute, 1)
  on conflict (scope) do update
  set window_start = excluded.window_start,
    attempts = case when limits.window_start = excluded.window_start then limits.attempts + 1 else 1 end;
  return true;
end;
$$;

revoke all on function public.take_call_rate_slot(uuid) from public, anon, authenticated;
grant execute on function public.take_call_rate_slot(uuid) to service_role;

commit;
