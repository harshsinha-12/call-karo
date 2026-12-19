begin;

create function public.allow_dashboard_login(target_key text, consume boolean, fallback_key text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  active_window bigint;
begin
  if fallback_key is null then
    return public.allow_dashboard_login(target_key, consume);
  end if;

  -- A separate ceiling prevents unknown clients from multiplying the limit by changing user agents.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dashboard-login:' || fallback_key, 0));
  active_window := floor(extract(epoch from clock_timestamp()) / 300);
  if exists (
    select 1 from public.dashboard_login_limits
    where client_key = fallback_key and window_start = active_window and attempts >= 30
  ) then return false; end if;

  if not public.allow_dashboard_login(target_key, consume) then return false; end if;

  if consume then
    insert into public.dashboard_login_limits as limits (client_key, window_start, attempts)
    values (fallback_key, active_window, 1)
    on conflict (client_key) do update set window_start = excluded.window_start,
      attempts = case when limits.window_start = excluded.window_start then limits.attempts + 1 else 1 end;
  end if;
  return true;
end;
$$;

revoke all on function public.allow_dashboard_login(text, boolean, text) from public, anon, authenticated;
grant execute on function public.allow_dashboard_login(text, boolean, text) to service_role;

commit;
