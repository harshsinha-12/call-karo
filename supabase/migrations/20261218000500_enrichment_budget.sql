begin;

create table public.monid_daily_usage (
  day date primary key,
  calls integer not null check (calls >= 0)
);
create table public.monid_enrichment_leases (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  lease_id uuid not null,
  expires_at timestamptz not null
);

alter table public.monid_daily_usage enable row level security;
alter table public.monid_enrichment_leases enable row level security;
revoke all on public.monid_daily_usage, public.monid_enrichment_leases from public, anon, authenticated;
grant select, insert, update, delete on public.monid_daily_usage, public.monid_enrichment_leases to service_role;

create function public.reserve_enrichment(target_id uuid, daily_cap integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  utc_day date := (now() at time zone 'UTC')::date;
  cached public.enrichments%rowtype;
  new_lease uuid;
begin
  -- Serialize reservations across all server instances on one database.
  perform pg_catalog.pg_advisory_xact_lock(562731, 1);

  select * into cached from public.enrichments where candidate_id = target_id
    and enriched_at > now() - interval '24 hours';
  if found then
    return jsonb_build_object('status', 'cached', 'enrichment', to_jsonb(cached));
  end if;
  if exists (select 1 from public.monid_enrichment_leases where candidate_id = target_id and expires_at > now()) then
    return jsonb_build_object('status', 'in_progress');
  end if;
  if daily_cap is null or daily_cap < 1 then
    return jsonb_build_object('status', 'cap_reached');
  end if;

  insert into public.monid_daily_usage as usage (day, calls)
  values (utc_day, 1)
  on conflict (day) do update set calls = usage.calls + 1 where usage.calls < daily_cap;
  if not found then return jsonb_build_object('status', 'cap_reached'); end if;

  new_lease := gen_random_uuid();
  insert into public.monid_enrichment_leases (candidate_id, lease_id, expires_at)
  values (target_id, new_lease, now() + interval '60 seconds')
  on conflict (candidate_id) do update set lease_id = excluded.lease_id, expires_at = excluded.expires_at;

  return jsonb_build_object('status', 'reserved', 'leaseId', new_lease);
end;
$$;

create function public.finish_enrichment(target_id uuid, reservation_id uuid, result jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 1);
  delete from public.monid_enrichment_leases where candidate_id = target_id and lease_id = reservation_id;
  if not found or result is null then return; end if;

  insert into public.enrichments (
    candidate_id, enriched_at, github, linkedin, suggested, priority_score, priority_reasons
  ) values (
    target_id, (result ->> 'enriched_at')::timestamptz, result -> 'github', result -> 'linkedin',
    result -> 'suggested', (result ->> 'priority_score')::integer, result -> 'priority_reasons'
  )
  on conflict (candidate_id) do update set
    enriched_at = excluded.enriched_at, github = excluded.github, linkedin = excluded.linkedin,
    suggested = excluded.suggested, priority_score = excluded.priority_score, priority_reasons = excluded.priority_reasons;
end;
$$;

revoke all on function public.reserve_enrichment(uuid, integer), public.finish_enrichment(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.reserve_enrichment(uuid, integer), public.finish_enrichment(uuid, uuid, jsonb)
  to service_role;

commit;
