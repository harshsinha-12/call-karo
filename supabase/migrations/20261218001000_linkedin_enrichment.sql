begin;

create or replace view public.verified_enrichments with (security_invoker = true) as
select * from public.enrichments
where (github -> 'personal_account_verified' = 'true'::jsonb or linkedin -> 'personal_profile_verified' = 'true'::jsonb)
  and (nullif(github, 'null'::jsonb) is null or github -> 'personal_account_verified' = 'true'::jsonb)
  and (nullif(linkedin, 'null'::jsonb) is null or linkedin -> 'personal_profile_verified' = 'true'::jsonb);

create function public.reserve_profile_enrichment(target_id uuid, daily_cap integer, sources jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  utc_day date := (now() at time zone 'UTC')::date;
  needs_github boolean := sources ->> 'github' is not null;
  needs_linkedin boolean := sources ->> 'linkedin' is not null;
  requested integer := needs_github::integer + needs_linkedin::integer;
  cached public.enrichments%rowtype;
  new_lease uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 1);

  if not exists (
    select 1 from public.candidates where id = target_id
      and github_url is not distinct from (sources ->> 'github_url')
      and linkedin_url is not distinct from (sources ->> 'linkedin_url')
  ) then return jsonb_build_object('status', 'profile_changed'); end if;

  select * into cached from public.verified_enrichments where candidate_id = target_id
    and enriched_at > now() - interval '24 hours'
    and (nullif(github, 'null'::jsonb) is not null) = needs_github
    and (nullif(linkedin, 'null'::jsonb) is not null) = needs_linkedin;
  if found then return jsonb_build_object('status', 'cached', 'enrichment', to_jsonb(cached)); end if;
  if exists (select 1 from public.monid_enrichment_leases where candidate_id = target_id and expires_at > now()) then
    return jsonb_build_object('status', 'in_progress');
  end if;
  if daily_cap is null or requested < 1 or daily_cap < requested then
    return jsonb_build_object('status', 'cap_reached');
  end if;

  insert into public.monid_daily_usage as usage (day, calls)
  values (utc_day, requested)
  on conflict (day) do update set calls = usage.calls + requested where usage.calls <= daily_cap - requested;
  if not found then return jsonb_build_object('status', 'cap_reached'); end if;

  new_lease := gen_random_uuid();
  insert into public.monid_enrichment_leases (candidate_id, lease_id, expires_at)
  values (target_id, new_lease, now() + interval '60 seconds')
  on conflict (candidate_id) do update set lease_id = excluded.lease_id, expires_at = excluded.expires_at;
  return jsonb_build_object('status', 'reserved', 'leaseId', new_lease);
end;
$$;

revoke all on function public.reserve_profile_enrichment(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_profile_enrichment(uuid, integer, jsonb) to service_role;

commit;
