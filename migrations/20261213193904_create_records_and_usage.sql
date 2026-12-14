-- Permanent storage for everything the app keeps.
--
-- records: one row per stored object (a problem, a dossier, a rubric, a competition, a decision ...).
--   workspace_id is a random capability held by one browser. The server scopes every query by it.
--   The server connects as the platform's admin role, so row level security does not filter it. Access is
--   enforced in server code, and these tables are deliberately not granted to the public Data API roles.
-- usage_daily: counters for the daily limits on model-backed actions, so a public demo cannot run up a bill.
create table public.records (
  workspace_id text        not null,
  collection   text        not null,
  id           text        not null,
  data         jsonb       not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, collection, id)
);
create index records_workspace_collection_idx on public.records (workspace_id, collection, created_at);
alter table public.records enable row level security;

create table public.usage_daily (
  day   date    not null,
  scope text    not null,
  key   text    not null,
  count integer not null default 0,
  primary key (day, scope, key)
);
alter table public.usage_daily enable row level security;
-- No grants and no policies on purpose: the Data API roles (anon, authenticated) can reach neither table.