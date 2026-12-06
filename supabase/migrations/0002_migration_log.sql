-- 0002: migration log.
--
-- Adds public.app_migrations so you can see which migration files have been
-- applied to this database. Records 0001 and itself.
-- (The loose patch files moved to supabase/legacy, supabase/seed and
-- supabase/docs in the same change; they are not part of this chain.)
--
-- Safe to re-run: a second run changes nothing (applied_at is never rewritten).

begin;

create table if not exists public.app_migrations (
  version     text primary key,
  applied_at  timestamptz not null default now()
);

-- Internal bookkeeping: no policy, so the API (anon/authenticated) sees nothing.
alter table public.app_migrations enable row level security;

insert into public.app_migrations (version) values
  ('0001_base_schema'),
  ('0002_migration_log')
on conflict (version) do nothing;

commit;

-- rollback (run by hand if you must undo this file):
--   begin;
--   drop table if exists public.app_migrations;
--   commit;
