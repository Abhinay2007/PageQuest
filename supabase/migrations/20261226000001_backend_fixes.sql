-- PageQuest backend correctness fixes (Dec 26, 2026)
-- - Atomic quiz answer judging / completion
-- - Reading session lifecycle, finish proof and idempotent completion count
-- - Atomic challenge submission
-- - Server-cached parsed document text + atomic passage import
-- - Word language for pronunciation without passage context
-- - Prevent invalid overwrite races and cap daily quest rewards

-- ---------------------------------------------------------------------------
-- Schema additions
-- ---------------------------------------------------------------------------

alter table public.word_bank
  add column if not exists language text;

alter table public.word_bank
  drop constraint if exists word_bank_language_check;
alter table public.word_bank
  add constraint word_bank_language_check
  check (language is null or language in ('hi', 'en', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'));

alter table public.document_parse_jobs
  add column if not exists parsed_text text;

alter table public.challenges
  add column if not exists invitee_attempt_id uuid references public.quiz_attempts (id) on delete set null;

create index if not exists challenges_passage_idx on public.challenges (passage_id);
create index if not exists challenges_invitee_idx on public.challenges (invitee_id);

-- Reading sessions can be abandoned when a reader switches passages, and a
-- reader may have only one active session at a time.
alter table public.reading_sessions
  drop constraint if exists reading_sessions_status_check;
alter table public.reading_sessions
  add constraint reading_sessions_status_check
  check (status in ('active', 'completed', 'abandoned'));

update public.reading_sessions rs
set status = 'abandoned'
where rs.status = 'active'
  and exists (
    select 1
    from public.reading_sessions newer
    where newer.user_id = rs.user_id
      and newer.status = 'active'
      and (
        newer.started_at > rs.started_at
        or (newer.started_at = rs.started_at and newer.id > rs.id)
      )
  );

create unique index if not exists reading_sessions_one_active_idx
  on public.reading_sessions (user_id)
  where status = 'active';

-- ---------------------------------------------------------------------------
-- XP ledger: keep existing rules and cap daily quest payouts at 3/day
-- ---------------------------------------------------------------------------

create or replace function public.award_xp_event(
  p_user_id uuid,
  p_kind text,
  p_points integer,
  p_passage_id text,
  p_day_key date,
  p_week_key date,
  p_ref_key text,
  p_metadata jsonb default '{}'::jsonb
)
returns table (awarded integer, duplicate boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_points integer;
  used_minutes integer;
  used_quests integer;
  room integer;
  final_points integer;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return query select 0, false;
    return;
  end if;

  select e.points into existing_points
  from public.xp_events e
  where e.user_id = p_user_id and e.ref_key = p_ref_key
  limit 1;
  if found then
    return query select 0, true;
    return;
  end if;

  final_points := greatest(0, coalesce(p_points, 0));
  if p_kind = 'minutes' then
    select coalesce(sum(e.points), 0)::integer into used_minutes
    from public.xp_events e
    where e.user_id = p_user_id and e.day_key = p_day_key and e.kind = 'minutes';
    room := greatest(0, 150 - used_minutes);
    final_points := least(final_points, room);
  elsif p_kind = 'quest' then
    select count(*)::integer into used_quests
    from public.xp_events e
    where e.user_id = p_user_id and e.day_key = p_day_key and e.kind = 'quest';
    if used_quests >= 3 then
      return query select 0, false;
      return;
    end if;
  end if;

  if final_points <= 0 then
    return query select 0, false;
    return;
  end if;

  insert into public.xp_events (user_id, kind, points, passage_id, day_key, week_key, ref_key, metadata)
  values (
    p_user_id,
    p_kind,
    final_points,
    p_passage_id,
    p_day_key,
    p_week_key,
    p_ref_key,
    coalesce(p_metadata, '{}'::jsonb)
  );

  return query select final_points, false;
exception
  when unique_violation then
    return query select 0, true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading sessions & passage finishes
-- ---------------------------------------------------------------------------

-- Start a session. Reuses an active session for the same passage; switching
-- passages abandons the previous active session so sessions cannot be farmed
-- in parallel.
create or replace function public.start_reading_session(
  p_user_id uuid,
  p_passage_id text,
  p_now timestamptz
)
returns table (session_id uuid, passage_id text, started_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.reading_sessions%rowtype;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return;
  end if;

  select * into v_session
  from public.reading_sessions
  where user_id = p_user_id and status = 'active'
  order by started_at desc, id desc
  limit 1
  for update;

  if found then
    if v_session.passage_id = p_passage_id then
      return query select v_session.id, v_session.passage_id, v_session.started_at;
      return;
    end if;
    update public.reading_sessions
    set status = 'abandoned'
    where id = v_session.id;
  end if;

  insert into public.reading_sessions (user_id, passage_id, started_at, status)
  values (p_user_id, p_passage_id, p_now, 'active')
  returning * into v_session;

  return query select v_session.id, v_session.passage_id, v_session.started_at;
end;
$$;

-- Complete an owned session atomically. Server clamps client-reported active
-- seconds to elapsed wall-clock time and the 2-hour session cap.
create or replace function public.complete_reading_session(
  p_user_id uuid,
  p_session_id uuid,
  p_client_active_seconds integer,
  p_now timestamptz
)
returns table (
  outcome text,
  session_id uuid,
  passage_id text,
  active_seconds integer,
  status text,
  completed_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.reading_sessions%rowtype;
  v_elapsed integer;
  v_effective integer;
begin
  select * into v_session
  from public.reading_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::text, null::integer, null::text, null::timestamptz;
    return;
  end if;

  if v_session.status = 'completed' then
    return query select
      'already'::text,
      v_session.id,
      v_session.passage_id,
      coalesce(v_session.active_seconds, 0),
      v_session.status,
      v_session.completed_at;
    return;
  end if;

  if v_session.status = 'abandoned' then
    return query select
      'abandoned'::text,
      v_session.id,
      v_session.passage_id,
      coalesce(v_session.active_seconds, 0),
      v_session.status,
      v_session.completed_at;
    return;
  end if;

  v_elapsed := greatest(0, floor(extract(epoch from (p_now - v_session.started_at)))::integer);
  v_effective := least(
    greatest(0, coalesce(p_client_active_seconds, 0)),
    v_elapsed + 5,
    7200
  );

  update public.reading_sessions
  set status = 'completed',
      completed_at = p_now,
      active_seconds = v_effective
  where id = v_session.id
  returning * into v_session;

  return query select
    'completed'::text,
    v_session.id,
    v_session.passage_id,
    v_effective,
    v_session.status,
    v_session.completed_at;
end;
$$;

-- Increment passage completion at most once per IST day; retries are idempotent.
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
    update public.passage_completions
    set completions = v_row.completions + 1,
        last_completed_at = p_now
    where user_id = p_user_id and passage_id = p_passage_id
    returning completions into v_count;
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
  values (p_user_id, p_passage_id, p_now, p_now, 1)
  returning completions into v_count;

  return query select v_count, true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Quiz answer judging / completion
-- ---------------------------------------------------------------------------

-- Persist a final open/voice answer verdict only if the attempt is still in
-- progress and the question has not been judged yet. This locks the verdict
-- against retries and concurrent judge requests.
create or replace function public.record_quiz_free_answer(
  p_attempt_id uuid,
  p_user_id uuid,
  p_question_index integer,
  p_mode text,
  p_answer jsonb
)
returns table (outcome text, responses jsonb)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_key text := p_question_index::text;
  v_responses jsonb;
  v_bucket jsonb;
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id
  for update;

  if not found or v_attempt.user_id <> p_user_id then
    return query select 'not_found'::text, null::jsonb;
    return;
  end if;

  if v_attempt.status <> 'in_progress' then
    return query select 'completed'::text, v_attempt.responses;
    return;
  end if;

  if coalesce(v_attempt.responses->'openAnswers', '{}'::jsonb) ? v_key
     or coalesce(v_attempt.responses->'voiceAnswers', '{}'::jsonb) ? v_key then
    return query select 'answered'::text, v_attempt.responses;
    return;
  end if;

  if p_mode = 'open' then
    v_bucket := coalesce(v_attempt.responses->'openAnswers', '{}'::jsonb);
    v_bucket := jsonb_set(v_bucket, array[v_key], p_answer, true);
    v_responses := jsonb_set(coalesce(v_attempt.responses, '{}'::jsonb), '{openAnswers}', v_bucket, true);
  elsif p_mode = 'voice' then
    v_bucket := coalesce(v_attempt.responses->'voiceAnswers', '{}'::jsonb);
    v_bucket := jsonb_set(v_bucket, array[v_key], p_answer, true);
    v_responses := jsonb_set(coalesce(v_attempt.responses, '{}'::jsonb), '{voiceAnswers}', v_bucket, true);
  else
    raise exception 'invalid quiz answer mode: %', p_mode;
  end if;

  update public.quiz_attempts
  set responses = v_responses
  where id = p_attempt_id;

  return query select 'saved'::text, v_responses;
end;
$$;

-- Complete an attempt and grant its quiz XP exactly once, even under concurrent
-- submit requests. Returns stored data when the attempt was already completed.
create or replace function public.complete_quiz_attempt(
  p_attempt_id uuid,
  p_user_id uuid,
  p_answers jsonb,
  p_feedback jsonb,
  p_score integer,
  p_xp_points integer,
  p_day_key date,
  p_week_key date,
  p_now timestamptz
)
returns table (
  outcome text,
  attempt_id uuid,
  score integer,
  xp_awarded integer,
  xp_already_awarded_today boolean,
  responses jsonb,
  completed_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_responses jsonb;
  v_award record;
  v_duplicate boolean;
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id
  for update;

  if not found or v_attempt.user_id <> p_user_id then
    return query select
      'not_found'::text, null::uuid, null::integer, null::integer, null::boolean, null::jsonb, null::timestamptz;
    return;
  end if;

  if v_attempt.status = 'completed' then
    if jsonb_typeof(v_attempt.responses->'xpAlreadyAwardedToday') = 'boolean' then
      v_duplicate := (v_attempt.responses->>'xpAlreadyAwardedToday')::boolean;
    else
      v_duplicate := coalesce(v_attempt.score, 0) > 0 and v_attempt.xp_awarded = 0;
    end if;
    return query select
      'already'::text,
      v_attempt.id,
      coalesce(v_attempt.score, 0),
      v_attempt.xp_awarded,
      v_duplicate,
      v_attempt.responses,
      v_attempt.completed_at;
    return;
  end if;

  v_responses := coalesce(v_attempt.responses, '{}'::jsonb)
    || jsonb_build_object('answers', p_answers, 'feedback', p_feedback);

  update public.quiz_attempts
  set status = 'completed',
      responses = v_responses,
      score = p_score,
      xp_awarded = 0,
      completed_at = p_now
  where id = v_attempt.id;

  select * into v_award
  from public.award_xp_event(
    p_user_id,
    'quiz',
    p_xp_points,
    v_attempt.passage_id,
    p_day_key,
    p_week_key,
    'quiz:' || v_attempt.passage_id || ':' || p_day_key::text,
    jsonb_build_object('attemptId', v_attempt.id, 'score', p_score)
  );

  v_duplicate := coalesce(v_award.duplicate, false);
  v_responses := jsonb_set(
    v_responses,
    '{xpAlreadyAwardedToday}',
    to_jsonb(v_duplicate),
    true
  );

  update public.quiz_attempts
  set xp_awarded = coalesce(v_award.awarded, 0),
      responses = v_responses
  where id = v_attempt.id
  returning * into v_attempt;

  return query select
    'completed'::text,
    v_attempt.id,
    coalesce(v_attempt.score, 0),
    v_attempt.xp_awarded,
    v_duplicate,
    v_attempt.responses,
    v_attempt.completed_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Async duels: claim challenge + save attempt + award XP atomically
-- ---------------------------------------------------------------------------

create or replace function public.submit_challenge_attempt(
  p_code text,
  p_user_id uuid,
  p_answers jsonb,
  p_feedback jsonb,
  p_score integer,
  p_xp_points integer,
  p_day_key date,
  p_week_key date,
  p_now timestamptz
)
returns table (
  outcome text,
  attempt_id uuid,
  xp_awarded integer,
  xp_already_awarded_today boolean,
  responses jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.challenges%rowtype;
  v_attempt public.quiz_attempts%rowtype;
  v_responses jsonb;
  v_award record;
  v_duplicate boolean;
begin
  select * into v_challenge
  from public.challenges
  where code = p_code
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::integer, null::boolean, null::jsonb;
    return;
  end if;

  if v_challenge.creator_id = p_user_id then
    return query select 'self'::text, null::uuid, null::integer, null::boolean, null::jsonb;
    return;
  end if;

  if v_challenge.invitee_score is not null then
    if v_challenge.invitee_id = p_user_id then
      if v_challenge.invitee_attempt_id is not null then
        select * into v_attempt from public.quiz_attempts where id = v_challenge.invitee_attempt_id;
      end if;
      return query select
        'already'::text,
        v_challenge.invitee_attempt_id,
        coalesce(v_attempt.xp_awarded, 0),
        coalesce((v_attempt.responses->>'xpAlreadyAwardedToday')::boolean, false),
        v_attempt.responses;
      return;
    end if;
    return query select 'taken'::text, null::uuid, null::integer, null::boolean, null::jsonb;
    return;
  end if;

  if p_now >= v_challenge.expires_at then
    return query select 'expired'::text, null::uuid, null::integer, null::boolean, null::jsonb;
    return;
  end if;

  v_responses := jsonb_build_object('answers', p_answers, 'feedback', p_feedback);

  insert into public.quiz_attempts (
    user_id,
    quiz_id,
    passage_id,
    status,
    responses,
    score,
    xp_awarded,
    started_at,
    completed_at
  )
  values (
    p_user_id,
    v_challenge.quiz_id,
    v_challenge.passage_id,
    'completed',
    v_responses,
    p_score,
    0,
    p_now,
    p_now
  )
  returning * into v_attempt;

  update public.challenges
  set invitee_id = p_user_id,
      invitee_score = p_score,
      invitee_attempt_id = v_attempt.id
  where code = v_challenge.code;

  select * into v_award
  from public.award_xp_event(
    p_user_id,
    'quiz',
    p_xp_points,
    v_challenge.passage_id,
    p_day_key,
    p_week_key,
    'quiz:' || v_challenge.passage_id || ':' || p_day_key::text,
    jsonb_build_object('source', 'challenge', 'code', v_challenge.code, 'attemptId', v_attempt.id, 'score', p_score)
  );

  v_duplicate := coalesce(v_award.duplicate, false);
  v_responses := jsonb_set(
    v_responses,
    '{xpAlreadyAwardedToday}',
    to_jsonb(v_duplicate),
    true
  );

  update public.quiz_attempts
  set xp_awarded = coalesce(v_award.awarded, 0),
      responses = v_responses
  where id = v_attempt.id
  returning * into v_attempt;

  return query select
    'created'::text,
    v_attempt.id,
    v_attempt.xp_awarded,
    v_duplicate,
    v_responses;
end;
$$;

-- ---------------------------------------------------------------------------
-- Document import: finalize passage creation + job link in one transaction
-- ---------------------------------------------------------------------------

create or replace function public.finalize_document_import(
  p_job_id text,
  p_user_id uuid,
  p_title text,
  p_lang text,
  p_paragraphs jsonb,
  p_parsed_text text,
  p_now timestamptz
)
returns table (outcome text, passage_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_parse_jobs%rowtype;
  v_passage_id uuid;
  v_count integer;
begin
  select * into v_job
  from public.document_parse_jobs
  where job_id = p_job_id and user_id = p_user_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  if v_job.passage_id is not null then
    return query select 'existing'::text, v_job.passage_id;
    return;
  end if;

  if v_job.status in ('failed', 'rejected') then
    return query select 'failed'::text, null::uuid;
    return;
  end if;

  if v_job.status not in ('completed', 'partially_completed') then
    return query select 'not_ready'::text, null::uuid;
    return;
  end if;

  select count(*)::integer into v_count
  from public.custom_passages
  where user_id = p_user_id;
  if v_count >= 50 then
    return query select 'limit'::text, null::uuid;
    return;
  end if;

  insert into public.custom_passages (
    user_id,
    title,
    lang,
    source,
    paragraphs,
    created_at
  )
  values (
    p_user_id,
    p_title,
    p_lang,
    'photo',
    p_paragraphs,
    p_now
  )
  returning id into v_passage_id;

  update public.document_parse_jobs
  set passage_id = v_passage_id,
      parsed_text = coalesce(nullif(p_parsed_text, ''), parsed_text),
      updated_at = p_now
  where job_id = v_job.job_id;

  return query select 'created'::text, v_passage_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: only server service_role can execute these RPCs
-- ---------------------------------------------------------------------------

revoke all on function public.award_xp_event(uuid, text, integer, text, date, date, text, jsonb) from public, anon, authenticated;
grant execute on function public.award_xp_event(uuid, text, integer, text, date, date, text, jsonb) to service_role;

revoke all on function public.start_reading_session(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.complete_reading_session(uuid, uuid, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.record_passage_completion(uuid, text, date, timestamptz) from public, anon, authenticated;
revoke all on function public.record_quiz_free_answer(uuid, uuid, integer, text, jsonb) from public, anon, authenticated;
revoke all on function public.complete_quiz_attempt(uuid, uuid, jsonb, jsonb, integer, integer, date, date, timestamptz) from public, anon, authenticated;
revoke all on function public.submit_challenge_attempt(text, uuid, jsonb, jsonb, integer, integer, date, date, timestamptz) from public, anon, authenticated;
revoke all on function public.finalize_document_import(text, uuid, text, text, jsonb, text, timestamptz) from public, anon, authenticated;

grant execute on function public.start_reading_session(uuid, text, timestamptz) to service_role;
grant execute on function public.complete_reading_session(uuid, uuid, integer, timestamptz) to service_role;
grant execute on function public.record_passage_completion(uuid, text, date, timestamptz) to service_role;
grant execute on function public.record_quiz_free_answer(uuid, uuid, integer, text, jsonb) to service_role;
grant execute on function public.complete_quiz_attempt(uuid, uuid, jsonb, jsonb, integer, integer, date, date, timestamptz) to service_role;
grant execute on function public.submit_challenge_attempt(text, uuid, jsonb, jsonb, integer, integer, date, date, timestamptz) to service_role;
grant execute on function public.finalize_document_import(text, uuid, text, text, jsonb, text, timestamptz) to service_role;
