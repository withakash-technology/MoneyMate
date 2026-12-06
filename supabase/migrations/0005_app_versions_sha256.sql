-- 0005: SHA-256 of the release APK, shown in the update dialog for a manual
-- check. Optional per row; when set it must be 64 hex characters.
--
-- Safe to re-run: a second run changes nothing.

begin;

alter table public.app_versions add column if not exists apk_sha256 text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'app_versions_apk_sha256_check'
       and conrelid = 'public.app_versions'::regclass
  ) then
    alter table public.app_versions
      add constraint app_versions_apk_sha256_check
      check (apk_sha256 is null or apk_sha256 ~* '^[0-9a-f]{64}$');
  end if;
end
$$;

insert into public.app_migrations (version) values ('0005_app_versions_sha256')
on conflict (version) do nothing;

commit;

-- rollback:
--   begin;
--   alter table public.app_versions drop constraint if exists app_versions_apk_sha256_check;
--   alter table public.app_versions drop column if exists apk_sha256;
--   delete from public.app_migrations where version = '0005_app_versions_sha256';
--   commit;
