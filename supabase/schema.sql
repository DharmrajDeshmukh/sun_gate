-- ============================================================
-- sun_gate Shared Cloud Schema (Supabase / PostgreSQL)
-- Zero-Auth Version: Uses Name + Registration No (`students`)
-- Safe & idempotent: run once in Supabase SQL Editor.
-- ============================================================

-- Clean up legacy auth trigger if it existed from an earlier schema
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

-- 1. STUDENTS (simple Name + Registration No directory)
create table if not exists public.students (
  reg_no text primary key,
  display_name text not null,
  avatar_color text not null default '#2a6bb5',
  created_at timestamptz not null default now()
);

alter table public.students enable row level security;

drop policy if exists "Students readable by all" on public.students;
create policy "Students readable by all"
  on public.students for select
  to anon, authenticated
  using (true);

drop policy if exists "Students insertable by all" on public.students;
create policy "Students insertable by all"
  on public.students for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Students updatable by all" on public.students;
create policy "Students updatable by all"
  on public.students for update
  to anon, authenticated
  using (true)
  with check (true);

-- 2. PAPERS (shared across all students)
create table if not exists public.papers (
  id bigint generated always as identity primary key,
  client_id text,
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
  created_by_reg_no text,
  created_by_name text not null default 'Member',
  created_at timestamptz not null default now()
);

-- Safe migrations if upgrading from the earlier auth.users schema
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'papers' and column_name = 'created_by_reg_no'
  ) then
    alter table public.papers add column created_by_reg_no text;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'papers' and column_name = 'created_by_name'
  ) then
    alter table public.papers add column created_by_name text not null default 'Member';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'papers' and column_name = 'client_id'
  ) then
    alter table public.papers add column client_id text;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'papers' and column_name = 'created_by'
  ) then
    alter table public.papers alter column created_by drop not null;
    alter table public.papers alter column created_by drop default;
  end if;
end $$;

create unique index if not exists idx_papers_client_id on public.papers(client_id);

alter table public.papers enable row level security;

drop policy if exists "Papers readable by all authenticated users" on public.papers;
drop policy if exists "Authenticated users can publish papers" on public.papers;
drop policy if exists "Only creator can update own paper" on public.papers;
drop policy if exists "Only creator can delete own paper" on public.papers;

drop policy if exists "Papers readable by all" on public.papers;
create policy "Papers readable by all"
  on public.papers for select
  to anon, authenticated
  using (true);

drop policy if exists "Papers insertable by all" on public.papers;
create policy "Papers insertable by all"
  on public.papers for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Papers updatable by all" on public.papers;
create policy "Papers updatable by all"
  on public.papers for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Papers deletable by all" on public.papers;
create policy "Papers deletable by all"
  on public.papers for delete
  to anon, authenticated
  using (true);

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
drop policy if exists "Paper creator can insert questions" on public.questions;
drop policy if exists "Paper creator can update questions" on public.questions;
drop policy if exists "Paper creator can delete questions" on public.questions;

drop policy if exists "Questions readable by all" on public.questions;
create policy "Questions readable by all"
  on public.questions for select
  to anon, authenticated
  using (true);

drop policy if exists "Questions insertable by all" on public.questions;
create policy "Questions insertable by all"
  on public.questions for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Questions updatable by all" on public.questions;
create policy "Questions updatable by all"
  on public.questions for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Questions deletable by all" on public.questions;
create policy "Questions deletable by all"
  on public.questions for delete
  to anon, authenticated
  using (true);

-- 4. ATTEMPTS (scoped by student_reg_no in app UI; summary ranked via RPC)
create table if not exists public.attempts (
  id bigint generated always as identity primary key,
  client_id text,
  student_reg_no text not null,
  student_name text not null,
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

-- Safe migrations if upgrading from the earlier auth.users schema
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attempts' and column_name = 'student_reg_no'
  ) then
    alter table public.attempts add column student_reg_no text not null default 'LEGACY';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attempts' and column_name = 'student_name'
  ) then
    alter table public.attempts add column student_name text not null default 'Candidate';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attempts' and column_name = 'client_id'
  ) then
    alter table public.attempts add column client_id text;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attempts' and column_name = 'user_id'
  ) then
    alter table public.attempts alter column user_id drop not null;
    alter table public.attempts alter column user_id drop default;
  end if;
end $$;

create unique index if not exists idx_attempts_client_id on public.attempts(client_id);
create index if not exists idx_attempts_student_reg on public.attempts(student_reg_no);
create index if not exists idx_attempts_paper on public.attempts(paper_id);

alter table public.attempts enable row level security;

drop policy if exists "Users can view only own attempts" on public.attempts;
drop policy if exists "Users can insert only own attempts" on public.attempts;
drop policy if exists "Users can update only own attempts" on public.attempts;
drop policy if exists "Users can delete only own attempts" on public.attempts;

drop policy if exists "Attempts readable by all" on public.attempts;
create policy "Attempts readable by all"
  on public.attempts for select
  to anon, authenticated
  using (true);

drop policy if exists "Attempts insertable by all" on public.attempts;
create policy "Attempts insertable by all"
  on public.attempts for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Attempts updatable by all" on public.attempts;
create policy "Attempts updatable by all"
  on public.attempts for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Attempts deletable by all" on public.attempts;
create policy "Attempts deletable by all"
  on public.attempts for delete
  to anon, authenticated
  using (true);

-- 5. SAFE LEADERBOARD RPC (best completed attempt per student_reg_no)
-- Returns summary columns only — zero raw answers or private history!
drop function if exists public.paper_leaderboard(bigint);
create or replace function public.paper_leaderboard(p_paper_id bigint)
returns table (
  rank bigint,
  student_name text,
  student_reg_no text,
  avatar_color text,
  total_score double precision,
  max_score double precision,
  score_percent double precision,
  accuracy double precision,
  time_taken_sec integer,
  submitted_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  with best_per_student as (
    select distinct on (upper(trim(a.student_reg_no)))
      upper(trim(a.student_reg_no)) as reg_no,
      a.student_name,
      a.total_score,
      a.max_score,
      a.score_percent,
      a.accuracy,
      a.time_taken_sec,
      a.submitted_at
    from public.attempts a
    where a.paper_id = p_paper_id
      and a.status = 'completed'
    order by
      upper(trim(a.student_reg_no)),
      a.total_score desc nulls last,
      a.accuracy desc nulls last,
      a.time_taken_sec asc
  )
  select
    dense_rank() over (
      order by b.total_score desc nulls last, b.accuracy desc nulls last, b.time_taken_sec asc
    ) as rank,
    coalesce(st.display_name, b.student_name, 'Student') as student_name,
    b.reg_no as student_reg_no,
    coalesce(st.avatar_color, '#2a6bb5') as avatar_color,
    b.total_score,
    b.max_score,
    b.score_percent,
    b.accuracy,
    b.time_taken_sec,
    b.submitted_at
  from best_per_student b
  left join public.students st on upper(trim(st.reg_no)) = b.reg_no
  order by rank asc, b.time_taken_sec asc;
$$;

grant execute on function public.paper_leaderboard(bigint) to anon, authenticated;

-- 6. SERVER CLOCK RPC (sync scheduled Waiting Lobby countdown across all PCs)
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
alter table public.papers replica identity full;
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

-- 8. FORCE POSTGREST SCHEMA CACHE RELOAD (fixes PGRST205 immediately)
notify pgrst, 'reload schema';
