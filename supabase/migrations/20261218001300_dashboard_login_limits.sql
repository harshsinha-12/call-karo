begin;

create table public.dashboard_login_limits (
  client_key text primary key,
  window_start bigint not null,
  attempts integer not null check (attempts > 0)
);

alter table public.dashboard_login_limits enable row level security;
revoke all on public.dashboard_login_limits from public, anon, authenticated;
grant select, insert, update, delete on public.dashboard_login_limits to service_role;

create function public.allow_dashboard_login(target_key text, consume boolean)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  active_window bigint := floor(extract(epoch from clock_timestamp()) / 300);
begin
  if not consume then
    return not exists (
      select 1 from public.dashboard_login_limits
      where client_key = target_key and window_start = active_window and attempts >= 5
    );
  end if;

  insert into public.dashboard_login_limits as limits (client_key, window_start, attempts)
  values (target_key, active_window, 1)
  on conflict (client_key) do update set window_start = excluded.window_start,
    attempts = case when limits.window_start = excluded.window_start then limits.attempts + 1 else 1 end
  where limits.window_start <> excluded.window_start or limits.attempts < 5;
  return found;
end;
$$;

revoke all on function public.allow_dashboard_login(text, boolean) from public, anon, authenticated;
grant execute on function public.allow_dashboard_login(text, boolean) to service_role;

commit;
