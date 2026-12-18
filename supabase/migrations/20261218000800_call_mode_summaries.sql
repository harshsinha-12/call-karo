begin;

create or replace view public.candidate_summaries with (security_invoker = true) as
select c.*,
  summaries.by_mode -> 'live' as "latestCall",
  case when e.candidate_id is null then null else jsonb_build_object(
    'score', e.priority_score, 'reasons', e.priority_reasons
  ) end as priority,
  summaries.by_mode -> 'test' as "latestTestCall"
from public.candidates c
left join lateral (
  select jsonb_object_agg(mode, jsonb_build_object(
    'id', latest.id,
    'mode', latest.mode,
    'status', latest.status,
    'created_at', latest.created_at,
    'outcome', latest.post_call -> 'call_outcome',
    'technical_score', latest.post_call -> 'technical_score',
    'judge_score', latest.judge -> 'technical_score',
    'recommendation', latest.post_call -> 'recommendation',
    'needs_review', coalesce(latest.judge ->> 'agreement' = 'needs_review', false)
  )) as by_mode
  from (
    select distinct on (mode) id, mode, status, created_at, post_call, judge
    from public.calls
    where candidate_id = c.id and mode in ('live', 'test')
    order by mode, created_at desc, id desc
  ) latest
) summaries on true
left join public.verified_enrichments e on e.candidate_id = c.id;

commit;
