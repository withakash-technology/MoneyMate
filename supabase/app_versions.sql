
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
  '1.6.0',
  9,
  'https://github.com/kamruj-akash/MoneyMate/releases/download/v1.6.0/MoneyMate-v1.6.0-arm64.apk',
  E'• Sign in with Google — the only way in now (email/password and email codes removed)\n• Login is required: an account backs up your data and restores it on any phone. Data from the old "continue without account" mode is merged into your account on first sign-in\n• New look: red × ink design in Dark and Light, with Settings → Appearance (System / Light / Dark)\n• New "m." logo, app icon and splash\n• Sync is safer: no more lost changes when saving quickly, correct order for new profiles, edits keep their own timestamp, and Force sync tells the truth\n• Recurring entries no longer drift to the 28th, duplicate across devices, or flood back in after a pause\n• "Session expired" banner and a warning before logout if changes are not uploaded yet\n• Built for Android 16 (API 36); arm64 build is about 35 MB',
  false
)
on conflict (platform) do update
  set version_name  = excluded.version_name,
      version_code  = excluded.version_code,
      apk_url       = excluded.apk_url,
      release_notes = excluded.release_notes,
      mandatory     = excluded.mandatory,
      released_at   = excluded.released_at;
