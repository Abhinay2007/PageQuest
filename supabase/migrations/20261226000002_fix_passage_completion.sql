-- Fix: record_passage_completion's RETURNING clause was ambiguous with the
-- RETURNS TABLE output column of the same name (`completions`). Compute the
-- new count in a local variable instead of using RETURNING.

create or replace function public.record_passage_completion(
  p_user_id uuid,
  p_passage_id text,
  p_day_key date,
  p_now timestamptz
)
returns table (completions integer, newly_completed boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.passage_completions%rowtype;
  v_count integer;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return query select 0, false;
    return;
  end if;

  select * into v_row
  from public.passage_completions
  where user_id = p_user_id and passage_id = p_passage_id
  for update;

  if found then
    if (v_row.last_completed_at at time zone 'Asia/Kolkata')::date = p_day_key then
      return query select v_row.completions, false;
      return;
    end if;
    v_count := v_row.completions + 1;
    update public.passage_completions
    set completions = v_count,
        last_completed_at = p_now
    where user_id = p_user_id and passage_id = p_passage_id;
    return query select v_count, true;
    return;
  end if;

  insert into public.passage_completions (
    user_id,
    passage_id,
    first_completed_at,
    last_completed_at,
    completions
  )
  values (p_user_id, p_passage_id, p_now, p_now, 1);

  return query select 1, true;
end;
$$;

revoke all on function public.record_passage_completion(uuid, text, date, timestamptz) from public, anon, authenticated;
grant execute on function public.record_passage_completion(uuid, text, date, timestamptz) to service_role;
