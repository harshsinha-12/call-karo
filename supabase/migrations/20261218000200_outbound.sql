begin;

create function public.settle_outbound_call(target_id uuid, provider_sid text, new_status text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  settled_status text;
begin
  if new_status not in ('queued', 'failed') then
    raise exception 'Invalid outbound status';
  end if;
  update public.calls
  set callkaro_call_sid = provider_sid, status = new_status
  where id = target_id and status = 'pending'
  returning status into settled_status;

  if not found then
    select status into strict settled_status from public.calls where id = target_id;
  end if;
  return settled_status;
end;
$$;

revoke all on function public.settle_outbound_call(uuid, text, text) from public, anon, authenticated;
grant execute on function public.settle_outbound_call(uuid, text, text) to service_role;

commit;
