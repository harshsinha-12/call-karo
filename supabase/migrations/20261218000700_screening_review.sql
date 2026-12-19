begin;

-- Keep prior cache rows, but require verification before serving or scoring them.
create view public.verified_enrichments with (security_invoker = true) as
select * from public.enrichments
where github -> 'personal_account_verified' = 'true'::jsonb;

revoke all on public.verified_enrichments from public, anon, authenticated;
grant select on public.verified_enrichments to service_role;

create or replace view public.candidate_summaries with (security_invoker = true) as
select c.*,
  case when latest.id is null then null else jsonb_build_object(
    'id', latest.id,
    'status', latest.status,
    'created_at', latest.created_at,
    'outcome', latest.post_call -> 'call_outcome',
    'technical_score', latest.post_call -> 'technical_score',
    'judge_score', latest.judge -> 'technical_score',
    'recommendation', latest.post_call -> 'recommendation',
    'needs_review', coalesce(latest.judge ->> 'agreement' = 'needs_review', false)
  ) end as "latestCall",
  case when e.candidate_id is null then null else jsonb_build_object(
    'score', e.priority_score, 'reasons', e.priority_reasons
  ) end as priority
from public.candidates c
left join lateral (
  select id, status, created_at, post_call, judge from public.calls
  where candidate_id = c.id and mode is distinct from 'test'
  order by created_at desc, id desc limit 1
) latest on true
left join public.verified_enrichments e on e.candidate_id = c.id;

create or replace function public.reserve_enrichment(target_id uuid, daily_cap integer)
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

  select * into cached from public.verified_enrichments where candidate_id = target_id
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

commit;
