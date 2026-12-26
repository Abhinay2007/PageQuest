-- Additional Sarvam models:
--   * Dictate clips for clean spoken open answers
--   * EmbeddingGemma 2 vectors for semantic library search
--   * Document AI Parse jobs for importing a page/PDF into My Library

alter table public.ai_usage
  drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage
  add constraint ai_usage_kind_check
  check (kind in (
    'quiz_generate', 'translate', 'tts', 'speech', 'prism', 'feedback',
    'quests', 'word_explain', 'document_parse', 'dictate', 'embed'
  ));

create table public.document_parse_jobs (
  job_id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  lang text not null check (lang in ('hi', 'en', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te')),
  status text not null default 'pending'
    check (status in ('pending', 'running', 'completed', 'partially_completed', 'failed', 'rejected')),
  passage_id uuid references public.custom_passages (id) on delete set null,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index document_parse_jobs_user_idx on public.document_parse_jobs (user_id, created_at desc);

create table public.passage_embeddings (
  passage_id text not null,
  model text not null,
  content_hash text not null,
  embedding jsonb not null check (jsonb_typeof(embedding) = 'array'),
  created_at timestamptz not null default now(),
  primary key (passage_id, model)
);

alter table public.document_parse_jobs enable row level security;
alter table public.passage_embeddings enable row level security;

revoke all on public.document_parse_jobs, public.passage_embeddings from anon, authenticated;
grant all on public.document_parse_jobs, public.passage_embeddings to service_role;
