-- Live Evaluation Lab: competition submissions, their evaluations, and sync runs.
--
-- Separate from public.records on purpose: these rows are shared by every visitor (one public competition), not scoped to a workspace.
-- The server connects as the platform's admin role and enforces access in code. Like the other tables, these get row level security
-- with no grants and no policies, so the public Data API roles (anon, authenticated) can reach none of them.
-- Engagement figures (likes, comments, views) are not stored anywhere: they must never influence an evaluation.

create table public.lab_submissions (
  id                  text        primary key,                 -- Builder Center submission id, without "/content/"
  title               text        not null,
  author_name         text        not null,
  categories          text[]      not null default '{}',
  has_repo            boolean     not null default false,
  has_live            boolean     not null default false,
  has_video           boolean     not null default false,
  published_at        timestamptz,
  content_hash        text        not null,                    -- sha256 of the fields an evaluation reads
  content_changed_at  timestamptz not null,
  removed             boolean     not null default false,      -- no longer listed by a complete sync; kept for history
  search_text         text        not null default '',         -- lower-cased title, author and description, for search
  data                jsonb       not null,                    -- the full record, including the original project URL
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index lab_submissions_published_idx on public.lab_submissions (published_at desc);
create index lab_submissions_changed_idx on public.lab_submissions (content_changed_at desc);
create index lab_submissions_categories_idx on public.lab_submissions using gin (categories);
alter table public.lab_submissions enable row level security;

create table public.lab_evaluations (
  id            text        primary key,
  submission_id text        not null references public.lab_submissions (id),
  status        text        not null check (status in ('queued', 'running', 'done', 'failed', 'lost')),
  cache_key     text        not null,                          -- hash of content, repository, rubric and engine versions
  requested_at  timestamptz not null,
  finished_at   timestamptz,
  data          jsonb       not null,
  created_at    timestamptz not null default now()
);
create index lab_evaluations_submission_idx on public.lab_evaluations (submission_id, requested_at desc);
create index lab_evaluations_cache_idx on public.lab_evaluations (cache_key, finished_at desc) where status = 'done';
-- At most one queued or running evaluation per submission: duplicate concurrent jobs are refused by the database itself.
create unique index lab_evaluations_one_active_idx on public.lab_evaluations (submission_id) where status in ('queued', 'running');
alter table public.lab_evaluations enable row level security;

create table public.lab_sync_runs (
  id          text        primary key,
  started_at  timestamptz not null,
  status      text        not null check (status in ('running', 'done', 'failed')),
  data        jsonb       not null
);
create index lab_sync_runs_started_idx on public.lab_sync_runs (started_at desc);
alter table public.lab_sync_runs enable row level security;
-- No grants and no policies on purpose (see the header).
