begin;

create view public.call_list with (security_invoker = true) as
select
  k.id,
  k.candidate_id as "candidateId",
  c.name as "candidateName",
  k.mode,
  k.status,
  k.created_at as "createdAt",
  k.post_call -> 'call_outcome' as outcome,
  k.post_call -> 'technical_score' as technical_score,
  k.post_call -> 'communication_score' as communication_score,
  k.judge -> 'technical_score' as judge_score,
  k.judge -> 'communication_score' as judge_communication_score,
  k.post_call -> 'recommendation' as recommendation,
  coalesce(k.judge ->> 'agreement' = 'needs_review', false) as needs_review
from public.calls k
left join public.candidates c on c.id = k.candidate_id;

revoke all on public.call_list from public, anon, authenticated;
grant select on public.call_list to service_role;

create function public.update_screening_candidate(target_id uuid, patch jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  previous public.candidates%rowtype;
  updated public.candidates%rowtype;
begin
  -- Coordinate profile changes with budget reservations and cache writes.
  perform pg_catalog.pg_advisory_xact_lock(562731, 1);
  select * into previous from public.candidates where id = target_id for update;
  if not found then return false; end if;

  updated := jsonb_populate_record(previous, patch);
  update public.candidates set
    name = updated.name, college = updated.college, graduation_year = updated.graduation_year,
    city = updated.city, phone = updated.phone, github_url = updated.github_url, linkedin_url = updated.linkedin_url
  where id = target_id;

  if previous.github_url is distinct from updated.github_url or previous.linkedin_url is distinct from updated.linkedin_url then
    delete from public.monid_enrichment_leases where candidate_id = target_id;
    delete from public.enrichments where candidate_id = target_id;
  end if;
  return true;
end;
$$;

create function public.finish_profile_enrichment(target_id uuid, reservation_id uuid, result jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(562731, 1);
  if not exists (
    select 1 from public.monid_enrichment_leases where candidate_id = target_id and lease_id = reservation_id
  ) then return false; end if;

  perform public.finish_enrichment(target_id, reservation_id, result);
  return true;
end;
$$;

revoke all on function public.update_screening_candidate(uuid, jsonb), public.finish_profile_enrichment(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_screening_candidate(uuid, jsonb), public.finish_profile_enrichment(uuid, uuid, jsonb)
  to service_role;

commit;
