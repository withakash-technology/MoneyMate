-- SEED (not a migration). Safe to re-run: it only ever moves the android row
-- forward (see the version_code guard at the bottom).

create table if not exists public.app_versions (
  platform       text primary key,
  version_name   text        not null,
  version_code   int         not null,
  apk_url        text,
  release_notes  text,
  mandatory      boolean     not null default false,
  released_at    timestamptz not null default now()
);

-- Anyone (even unauthenticated / offline-mode users) can read this; nothing
-- secret here, just the latest published version. Writes are restricted to
-- service-role / dashboard.
alter table public.app_versions enable row level security;

drop policy if exists "anyone reads app_versions" on public.app_versions;
create policy "anyone reads app_versions"
  on public.app_versions for select
  using (true);

-- Seed the current Android release so the feature works immediately after
-- the app is rebuilt. Use upsert so re-running the script is safe.
insert into public.app_versions (platform, version_name, version_code, apk_url, release_notes, mandatory)
values (
  'android',
  '1.6.1',
  10,
  'https://github.com/kamruj-akash/MoneyMate/releases/download/v1.6.1/MoneyMate-v1.6.1-arm64.apk',
  E'• Redesigned app: a bold balance card with daily-spend bars, quick actions, and a "left to spend" budget meter on Home\n• New labelled bottom bar with a centred add button\n• History grouped by day with a net total per day; Add screen is amount-first with a category grid and a pinned Save button\n• Analytics shows where your money went as a stacked bar with ranked categories\n• Cleaner Settings with icon tiles; fixes saving a transaction twice when tapping Save quickly',
  false
)
on conflict (platform) do update
  set version_name  = excluded.version_name,
      version_code  = excluded.version_code,
      apk_url       = excluded.apk_url,
      release_notes = excluded.release_notes,
      mandatory     = excluded.mandatory,
      released_at   = excluded.released_at
  -- Never downgrade: re-running this seed after a newer release was published
  -- must not roll the row back.
  where public.app_versions.version_code < excluded.version_code;
