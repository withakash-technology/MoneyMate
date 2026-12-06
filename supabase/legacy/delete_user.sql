-- LEGACY patch for the ORIGINAL project only (0001_base_schema.sql already
-- defines delete_user, and 0003_sync_v2.sql replaces it with a version that
-- also clears the user's tombstones).
--
-- Safe to re-run: the function is created only when it does not exist yet, so
-- re-running this file can never overwrite the newer definition from 0003.
--
-- Allow a signed-in user to delete their own auth account. The anon key used
-- by the mobile client cannot touch auth.users, so we expose a SECURITY
-- DEFINER RPC that only targets auth.uid(). Apps call it via
--   await supabase.rpc('delete_user')

do $outer$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'delete_user'
  ) then
    execute $fn$
      create function public.delete_user()
      returns void
      language plpgsql
      security definer
      set search_path = public, auth
      as $body$
      declare
        uid uuid := auth.uid();
      begin
        if uid is null then
          raise exception 'Not authenticated';
        end if;
        delete from auth.users where id = uid;
      end;
      $body$
    $fn$;
    revoke all on function public.delete_user() from public, anon;
    grant execute on function public.delete_user() to authenticated;
  end if;
end
$outer$;
