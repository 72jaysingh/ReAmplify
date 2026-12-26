-- The one job table for every check ReAmplify runs on a submission (video, live site, code build, problem re-check).
-- Owner's decision 2026-12-26: jobs live in the existing Postgres database, not in DynamoDB, Streams, SQS and EventBridge.
-- Like the other tables: row level security on, no grants and no policies, so the public Data API roles reach nothing. The server and
-- the workers connect as the admin role and enforce access in code.
create table public.probe_jobs (
  id            text        primary key,
  kind          text        not null check (kind in ('video', 'site', 'code', 'problem')),
  dedupe_key    text        not null,                         -- what is being checked, e.g. the address or the video hash
  status        text        not null check (status in ('queued', 'running', 'done', 'dead')),
  attempts      integer     not null default 0,
  max_attempts  integer     not null default 3,
  available_at  timestamptz not null,                         -- a retry waits until this time
  lease_owner   text,                                         -- the worker that holds the job while it runs
  lease_until   timestamptz,                                  -- after this, another worker may take the job over
  input         jsonb       not null,
  result        jsonb,
  last_error    text,
  created_at    timestamptz not null,
  updated_at    timestamptz not null
);
-- One active job per thing being checked.
create unique index probe_jobs_active_uq on public.probe_jobs (kind, dedupe_key) where status in ('queued', 'running');
create index probe_jobs_ready_idx on public.probe_jobs (status, available_at);
create index probe_jobs_key_idx on public.probe_jobs (kind, dedupe_key, created_at desc);
alter table public.probe_jobs enable row level security;
