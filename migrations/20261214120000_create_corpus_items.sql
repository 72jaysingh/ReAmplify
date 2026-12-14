-- Public posts collected from Hacker News, Stack Exchange and GitHub: a short excerpt and a link each. No author name or profile is stored.
-- Like the other tables, this one is reached only by the server (admin role), so it has no grants and no policies for the Data API roles.
create table public.corpus_items (
  id            text        primary key,
  source        text        not null,
  external_id   text        not null,
  url           text        not null,
  title         text        not null,
  excerpt       text        not null,
  tags          text[]      not null default '{}',
  signals       jsonb       not null default '{}',
  posted_at     timestamptz not null,
  retrieved_at  timestamptz not null,
  content_hash  text        not null,
  terms_note    text        not null default 'unknown',
  search        tsvector generated always as (to_tsvector('english', title || ' ' || excerpt)) stored,
  unique (source, external_id)
);
create index corpus_items_search_idx on public.corpus_items using gin (search);
create index corpus_items_source_idx on public.corpus_items (source, retrieved_at);
alter table public.corpus_items enable row level security;