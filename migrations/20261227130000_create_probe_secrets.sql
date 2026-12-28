-- Secrets the check workers need, such as the YouTube cookies yt-dlp uses. Every save is a new version and nothing is overwritten,
-- so a deleted or bad file can be restored from an earlier version. Only ciphertext is stored (AES-256-GCM, key PROBES_SECRETS_KEY,
-- held by the server): a copy of this table alone does not reveal a secret. `meta` holds names, counts and dates, never values.
-- Like the other tables: row level security on, no grants, no policies; the server connects as the admin role.
create table public.probe_secrets (
  name        text        not null,
  version     integer     not null,
  ciphertext  text        not null,                 -- base64
  iv          text        not null,                 -- base64, 12 bytes
  tag         text        not null,                 -- base64, GCM authentication tag
  meta        jsonb       not null,
  created_at  timestamptz not null,
  deleted_at  timestamptz,                          -- set by delete; the row stays so it can be restored
  primary key (name, version)
);
alter table public.probe_secrets enable row level security;
