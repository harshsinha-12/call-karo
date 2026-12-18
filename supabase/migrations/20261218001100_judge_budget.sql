begin;

create table public.judge_daily_usage (
  day date primary key,
  attempts integer not null check (attempts > 0)
);

alter table public.judge_daily_usage enable row level security;
revoke all on public.judge_daily_usage from public, anon, authenticated;
grant select, insert, update on public.judge_daily_usage to service_role;

-- Reserve time independently from saved results, including provider errors and in-flight requests.
create table public.judge_cooldowns (
  call_key text primary key,
  attempted_at timestamptz not null
);

alter table public.judge_cooldowns enable row level security;
revoke all on public.judge_cooldowns from public, anon, authenticated;
grant select, insert, update, delete on public.judge_cooldowns to service_role;

create function public.reserve_judge_attempt(target_key text, daily_cap integer)
returns text
language plpgsql
set search_path = ''
as $$
declare
  attempted timestamptz;
  utc_day date;
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 3);
  attempted := clock_timestamp();
  utc_day := (attempted at time zone 'UTC')::date;

  if daily_cap is null or daily_cap < 1 then return 'cap_reached'; end if;
  if exists (
    select 1 from public.judge_cooldowns where call_key = target_key
      and attempted_at > attempted - interval '1 minute'
  ) then return 'cooldown'; end if;

  insert into public.judge_daily_usage as usage (day, attempts)
  values (utc_day, 1)
  on conflict (day) do update set attempts = usage.attempts + 1 where usage.attempts < daily_cap;
  if not found then return 'cap_reached'; end if;

  delete from public.judge_cooldowns where attempted_at <= attempted - interval '1 minute';
  insert into public.judge_cooldowns (call_key, attempted_at) values (target_key, attempted)
  on conflict (call_key) do update set attempted_at = excluded.attempted_at;
  return 'reserved';
end;
$$;

revoke all on function public.reserve_judge_attempt(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_judge_attempt(text, integer) to service_role;

commit;
