-- PageQuest v2 initial schema
-- All authoritative writes go through server route handlers using the service role.
-- Client roles have no direct table access; RLS is enabled with no permissive policies.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 24),
  avatar text not null check (avatar in ('fox', 'owl', 'robot', 'tiger')),
  timezone text not null default 'Asia/Kolkata',
  streak integer not null default 0 check (streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  freezes integer not null default 1 check (freezes >= 0),
  last_read_day date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('minutes', 'finish', 'quiz', 'quest')),
  points integer not null check (points > 0),
  passage_id text,
  day_key date not null,
  week_key date not null,
  ref_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, ref_key)
);

create index xp_events_user_week_idx on public.xp_events (user_id, week_key);
create index xp_events_user_day_idx on public.xp_events (user_id, day_key);
create index xp_events_week_idx on public.xp_events (week_key);

create table public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  passage_id text not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  active_seconds integer check (active_seconds >= 0),
  status text not null default 'active' check (status in ('active', 'completed')),
  created_at timestamptz not null default now()
);

create index reading_sessions_user_idx on public.reading_sessions (user_id, status);

create table public.passage_completions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  passage_id text not null,
  first_completed_at timestamptz not null default now(),
  last_completed_at timestamptz not null default now(),
  completions integer not null default 1 check (completions >= 1),
  primary key (user_id, passage_id)
);

create table public.quiz_bank (
  id uuid primary key default gen_random_uuid(),
  passage_id text not null,
  language text not null check (language in ('hi', 'en')),
  prompt_version text not null,
  model text not null,
  questions jsonb not null,
  created_at timestamptz not null default now(),
  unique (passage_id, language, prompt_version)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  quiz_id uuid not null references public.quiz_bank (id) on delete restrict,
  passage_id text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  responses jsonb not null default '{}'::jsonb,
  score integer check (score >= 0 and score <= 3),
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create unique index quiz_attempts_one_active_idx
  on public.quiz_attempts (user_id, quiz_id)
  where status = 'in_progress';

create index quiz_attempts_user_passage_idx on public.quiz_attempts (user_id, passage_id);

create table public.translation_cache (
  hash text primary key,
  source_lang text not null,
  target_lang text not null,
  model text not null,
  translated_text text not null,
  created_at timestamptz not null default now()
);

create table public.audio_cache (
  hash text primary key,
  bucket text not null,
  path text not null,
  mime text not null,
  model text not null,
  speaker text not null,
  language_code text not null,
  char_count integer not null check (char_count > 0),
  created_at timestamptz not null default now()
);

create table public.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_key date not null,
  kind text not null check (kind in ('quiz_generate', 'translate', 'tts', 'speech', 'prism', 'feedback', 'quests', 'word_explain', 'document_parse')),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, day_key, kind)
);

create table public.quests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_key date not null,
  quests jsonb not null,
  model text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day_key)
);

create table public.word_bank (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  word text not null check (char_length(btrim(word)) between 1 and 100),
  passage_id text,
  meaning text not null,
  example text not null,
  created_at timestamptz not null default now(),
  unique (user_id, word, passage_id)
);

create table public.word_cache (
  hash text primary key,
  word text not null,
  passage_id text not null,
  language text not null check (language in ('hi', 'en')),
  meaning text not null,
  example text not null,
  model text not null,
  created_at timestamptz not null default now()
);

create table public.custom_passages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  lang text not null check (lang in ('hi', 'en')),
  source text not null check (source in ('paste', 'photo')),
  paragraphs jsonb not null,
  created_at timestamptz not null default now()
);

create index custom_passages_user_idx on public.custom_passages (user_id);

create table public.challenges (
  code text primary key check (code ~ '^[A-Z0-9]{6,10}$'),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  quiz_id uuid not null references public.quiz_bank (id) on delete restrict,
  passage_id text not null,
  creator_score integer not null check (creator_score >= 0 and creator_score <= 3),
  invitee_id uuid references public.profiles (id) on delete set null,
  invitee_score integer check (invitee_score >= 0 and invitee_score <= 3),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Weekly league queries (called with service role from server routes)
-- ---------------------------------------------------------------------------

create or replace function public.get_weekly_leaderboard(p_week_key date, p_limit integer default 50)
returns table (
  rank bigint,
  user_id uuid,
  display_name text,
  avatar text,
  weekly_xp bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with totals as (
    select
      p.id as user_id,
      p.display_name,
      p.avatar,
      sum(e.points)::bigint as weekly_xp,
      min(e.created_at) as first_xp_at
    from public.xp_events e
    join public.profiles p on p.id = e.user_id
    where e.week_key = p_week_key
    group by p.id, p.display_name, p.avatar
  )
  select
    row_number() over (order by t.weekly_xp desc, t.first_xp_at asc, t.user_id asc) as rank,
    t.user_id,
    t.display_name,
    t.avatar,
    t.weekly_xp
  from totals t
  order by rank
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

create or replace function public.get_user_weekly_rank(p_user_id uuid, p_week_key date)
returns table (
  rank bigint,
  weekly_xp bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with totals as (
    select
      p.id as user_id,
      sum(e.points)::bigint as weekly_xp,
      min(e.created_at) as first_xp_at
    from public.xp_events e
    join public.profiles p on p.id = e.user_id
    where e.week_key = p_week_key
    group by p.id
  ),
  ranked as (
    select
      t.user_id,
      t.weekly_xp,
      row_number() over (order by t.weekly_xp desc, t.first_xp_at asc, t.user_id asc) as rank
    from totals t
  )
  select r.rank, r.weekly_xp
  from ranked r
  where r.user_id = p_user_id;
$$;

-- Aggregate XP totals used by profile/dashboard responses.
create or replace function public.get_user_progress_summary(
  p_user_id uuid,
  p_day_key date,
  p_week_key date
)
returns table (
  total_xp bigint,
  weekly_xp bigint,
  today_xp bigint,
  today_minutes_xp bigint,
  today_finish_xp bigint,
  today_quiz_xp bigint,
  today_quest_xp bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(e.points), 0)::bigint as total_xp,
    coalesce(sum(e.points) filter (where e.week_key = p_week_key), 0)::bigint as weekly_xp,
    coalesce(sum(e.points) filter (where e.day_key = p_day_key), 0)::bigint as today_xp,
    coalesce(sum(e.points) filter (where e.day_key = p_day_key and e.kind = 'minutes'), 0)::bigint as today_minutes_xp,
    coalesce(sum(e.points) filter (where e.day_key = p_day_key and e.kind = 'finish'), 0)::bigint as today_finish_xp,
    coalesce(sum(e.points) filter (where e.day_key = p_day_key and e.kind = 'quiz'), 0)::bigint as today_quiz_xp,
    coalesce(sum(e.points) filter (where e.day_key = p_day_key and e.kind = 'quest'), 0)::bigint as today_quest_xp
  from public.xp_events e
  where e.user_id = p_user_id;
$$;

-- Idempotent XP award. Serialises per user, enforces once-per-ref_key and the
-- 150 XP/day cap on 'minutes' awards. Returns (awarded points, was_duplicate).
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

-- Atomic per-user daily AI quota. Returns true if the request may proceed.
create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_day_key date,
  p_kind text,
  p_limit integer,
  p_amount integer default 1
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  if p_amount < 1 or p_limit < 1 or p_amount > p_limit then
    return false;
  end if;

  insert into public.ai_usage (user_id, day_key, kind, request_count)
  values (p_user_id, p_day_key, p_kind, p_amount)
  on conflict (user_id, day_key, kind)
  do update set request_count = public.ai_usage.request_count + p_amount
  where public.ai_usage.request_count + p_amount <= p_limit
  returning request_count into new_count;

  return new_count is not null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges & RLS: no direct browser access. All access is server-side.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.xp_events enable row level security;
alter table public.reading_sessions enable row level security;
alter table public.passage_completions enable row level security;
alter table public.quiz_bank enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.translation_cache enable row level security;
alter table public.audio_cache enable row level security;
alter table public.ai_usage enable row level security;
alter table public.quests enable row level security;
alter table public.word_bank enable row level security;
alter table public.word_cache enable row level security;
alter table public.custom_passages enable row level security;
alter table public.challenges enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

revoke all on function public.get_weekly_leaderboard(date, integer) from public, anon, authenticated;
revoke all on function public.get_user_weekly_rank(uuid, date) from public, anon, authenticated;
revoke all on function public.get_user_progress_summary(uuid, date, date) from public, anon, authenticated;
revoke all on function public.award_xp_event(uuid, text, integer, text, date, date, text, jsonb) from public, anon, authenticated;
revoke all on function public.consume_ai_quota(uuid, date, text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_weekly_leaderboard(date, integer) to service_role;
grant execute on function public.get_user_weekly_rank(uuid, date) to service_role;
grant execute on function public.get_user_progress_summary(uuid, date, date) to service_role;
grant execute on function public.award_xp_event(uuid, text, integer, text, date, date, text, jsonb) to service_role;
grant execute on function public.consume_ai_quota(uuid, date, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Storage: private audio cache, served through short-lived signed URLs
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'audio-cache',
  'audio-cache',
  false,
  10485760,
  array['audio/wav', 'audio/mpeg', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/flac']
)
on conflict (id) do nothing;

-- No storage.objects policies for anon/authenticated: service role handles all access.
