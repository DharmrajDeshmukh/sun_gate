-- ============================================================
-- sun_gate Shared Cloud Schema (Supabase / PostgreSQL)
-- Paste this entire file into Supabase SQL Editor and click Run.
-- ============================================================

-- 1. PROFILES (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_color text not null default '#2a6bb5',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Auto-create profile row when a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  colors text[] := array['#2a6bb5', '#0f766e', '#7c3aed', '#b45309', '#be123c', '#1d4ed8', '#15803d', '#9333ea'];
  chosen_color text;
begin
  chosen_color := colors[1 + floor(random() * array_length(colors, 1))::int];
  insert into public.profiles (id, display_name, avatar_color)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'avatar_color'), ''), chosen_color)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. PAPERS (shared across all authenticated users)
create table if not exists public.papers (
  id bigint generated always as identity primary key,
  exam_id text not null unique,
  title text not null default '',
  sunday_date text not null,
  target_exam text not null default 'GATE DA',
  syllabus text not null,
  total_questions integer not null,
  total_marks double precision not null,
  duration_minutes integer not null default 60,
  sections_json jsonb not null default '[]'::jsonb,
  is_scheduled boolean not null default false,
  scheduled_start_at timestamptz,
  is_timed boolean not null default true,
  strict_mode boolean not null default false,
  raw_content text not null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.papers enable row level security;

drop policy if exists "Papers readable by all authenticated users" on public.papers;
create policy "Papers readable by all authenticated users"
  on public.papers for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can publish papers" on public.papers;
create policy "Authenticated users can publish papers"
  on public.papers for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "Only creator can update own paper" on public.papers;
create policy "Only creator can update own paper"
  on public.papers for update
  to authenticated
  using (auth.uid() = created_by)
  with check (auth.uid() = created_by);

drop policy if exists "Only creator can delete own paper" on public.papers;
create policy "Only creator can delete own paper"
  on public.papers for delete
  to authenticated
  using (auth.uid() = created_by);

-- 3. QUESTIONS (shared with papers)
create table if not exists public.questions (
  id bigint generated always as identity primary key,
  paper_id bigint not null references public.papers(id) on delete cascade,
  orig_id text not null,
  order_index integer not null default 0,
  section text not null,
  type text not null check (type in ('MCQ', 'MSQ', 'NAT')),
  marks double precision not null,
  neg double precision not null default 0,
  neg_label text not null default '0',
  topic text not null default 'General',
  difficulty text not null default 'Medium',
  tag text not null default '',
  question_text text not null,
  options_json jsonb not null default '{}'::jsonb,
  answer_key text not null,
  tolerance double precision not null default 0,
  explanation text not null default '',
  normalized_text text not null default '',
  content_hash text not null,
  unique (paper_id, orig_id)
);

create index if not exists idx_questions_hash on public.questions(content_hash);
create index if not exists idx_questions_paper on public.questions(paper_id);

alter table public.questions enable row level security;

drop policy if exists "Questions readable by all authenticated users" on public.questions;
create policy "Questions readable by all authenticated users"
  on public.questions for select
  to authenticated
  using (true);

drop policy if exists "Paper creator can insert questions" on public.questions;
create policy "Paper creator can insert questions"
  on public.questions for insert
  to authenticated
  with check (
    exists (
      select 1 from public.papers p
      where p.id = paper_id and p.created_by = auth.uid()
    )
  );

drop policy if exists "Paper creator can update questions" on public.questions;
create policy "Paper creator can update questions"
  on public.questions for update
  to authenticated
  using (
    exists (
      select 1 from public.papers p
      where p.id = paper_id and p.created_by = auth.uid()
    )
  );

drop policy if exists "Paper creator can delete questions" on public.questions;
create policy "Paper creator can delete questions"
  on public.questions for delete
  to authenticated
  using (
    exists (
      select 1 from public.papers p
      where p.id = paper_id and p.created_by = auth.uid()
    )
  );

-- 4. ATTEMPTS (strictly private per user)
create table if not exists public.attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  paper_id bigint not null references public.papers(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  shuffle_seed bigint not null,
  shuffle_options boolean not null default false,
  question_order_json jsonb not null default '[]'::jsonb,
  current_question_index integer not null default 0,
  remaining_seconds integer not null default 0,
  is_timed boolean not null default true,
  strict_mode boolean not null default false,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  submission_reason text not null default 'MANUAL',
  total_score double precision,
  max_score double precision,
  score_percent double precision,
  accuracy double precision,
  attempt_rate double precision,
  correct_count integer default 0,
  wrong_count integer default 0,
  unattempted_count integer default 0,
  negative_marks_lost double precision default 0,
  time_taken_sec integer not null default 0,
  violation_count integer not null default 0,
  violation_logs_json jsonb not null default '[]'::jsonb,
  responses_json jsonb not null default '{}'::jsonb,
  question_timings_json jsonb not null default '{}'::jsonb
);

create index if not exists idx_attempts_user on public.attempts(user_id);
create index if not exists idx_attempts_paper on public.attempts(paper_id);

alter table public.attempts enable row level security;

drop policy if exists "Users can view only own attempts" on public.attempts;
create policy "Users can view only own attempts"
  on public.attempts for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert only own attempts" on public.attempts;
create policy "Users can insert only own attempts"
  on public.attempts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update only own attempts" on public.attempts;
create policy "Users can update only own attempts"
  on public.attempts for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete only own attempts" on public.attempts;
create policy "Users can delete only own attempts"
  on public.attempts for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. SAFE LEADERBOARD RPC (no raw answers or private analytics exposed!)
-- Uses each user's BEST completed attempt for the given paper.
create or replace function public.paper_leaderboard(p_paper_id bigint)
returns table (
  display_name text,
  avatar_color text,
  total_score double precision,
  max_score double precision,
  score_percent double precision,
  accuracy double precision,
  time_taken_sec integer,
  submitted_at timestamptz,
  rank bigint
)
language sql
security definer
set search_path = public
stable
as $$
  with best_per_user as (
    select distinct on (a.user_id)
      a.user_id,
      a.total_score,
      a.max_score,
      a.score_percent,
      a.accuracy,
      a.time_taken_sec,
      a.submitted_at
    from public.attempts a
    where a.paper_id = p_paper_id
      and a.status = 'completed'
    order by a.user_id, a.total_score desc nulls last, a.accuracy desc nulls last, a.time_taken_sec asc
  )
  select
    coalesce(pr.display_name, 'Candidate') as display_name,
    coalesce(pr.avatar_color, '#2a6bb5') as avatar_color,
    b.total_score,
    b.max_score,
    b.score_percent,
    b.accuracy,
    b.time_taken_sec,
    b.submitted_at,
    dense_rank() over (order by b.total_score desc nulls last, b.accuracy desc nulls last, b.time_taken_sec asc) as rank
  from best_per_user b
  left join public.profiles pr on pr.id = b.user_id
  order by rank asc, b.time_taken_sec asc;
$$;

grant execute on function public.paper_leaderboard(bigint) to authenticated;

-- 6. SERVER CLOCK RPC (sync waiting lobby unlock time for all users)
create or replace function public.get_server_time()
returns timestamptz
language sql
security definer
stable
as $$
  select now();
$$;

grant execute on function public.get_server_time() to anon, authenticated;

-- 7. ENABLE REALTIME FOR PAPERS (idempotent)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'papers'
  ) then
    alter publication supabase_realtime add table public.papers;
  end if;
end $$;
