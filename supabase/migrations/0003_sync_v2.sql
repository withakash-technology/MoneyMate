-- 0003: sync v2 server side.
--
--   * sync_seq + server_seq column (cursor for incremental pull)
--   * BEFORE INSERT/UPDATE trigger: updated_at = now(), server_seq = nextval
--   * sync_tombstones, written by an AFTER DELETE trigger (covers cascades)
--   * sync_pull(p_table, p_since, p_limit) RPC
--   * sync_meta.purge_horizon + purge_sync_tombstones(p_days) (+ pg_cron job if
--     the extension is available)
--
-- Backward compatible with the 1.6.x client: it still hard-deletes, still
-- sends its own updated_at (now overwritten by the server) and still sends
-- the same columns. Take a pg_dump first.
--
-- Safe to re-run: a second run changes nothing.
--
-- Known limit of any sequence cursor: a transaction that took a low seq but
-- commits after a higher one could be skipped by a pull in between. Writes of
-- one user are tiny, single-statement and sequential, so this is very rare;
-- the 2.0 client should pull with a small overlap (since - 100) and upsert
-- idempotently.

begin;

create sequence if not exists public.sync_seq;

-- ------------------------------------------------------------ server_seq
do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'recurring_transactions', 'transactions'] loop
    execute format('alter table public.%I add column if not exists server_seq bigint', t);
  end loop;
end
$$;

-- One-time backfill. Runs BEFORE the stamp trigger exists so it does not touch
-- updated_at. Only rows still NULL are touched, so a re-run is a no-op.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'recurring_transactions', 'transactions'] loop
    execute format(
      'update public.%I set server_seq = nextval(''public.sync_seq'') where server_seq is null', t);
    execute format('alter table public.%I alter column server_seq set not null', t);
    execute format(
      'create index if not exists %I on public.%I (user_id, server_seq)',
      t || '_user_seq_idx', t);
  end loop;
end
$$;

-- --------------------------------------------------------- stamp trigger
-- SECURITY DEFINER so signed-in users do not need USAGE on the sequence.
create or replace function public.sync_stamp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  new.server_seq := nextval('public.sync_seq');
  return new;
end;
$$;
revoke all on function public.sync_stamp() from public, anon, authenticated;

-- -------------------------------------------------------------- tombstones
-- No foreign key to auth.users on purpose: deleting an auth user cascades to
-- their rows, which write tombstones; an FK would block that delete.
create table if not exists public.sync_tombstones (
  table_name  text        not null check (table_name in
                ('profiles', 'categories', 'recurring_transactions', 'transactions')),
  row_id      uuid        not null,
  user_id     uuid        not null,
  deleted_at  timestamptz not null default now(),
  server_seq  bigint      not null,
  primary key (table_name, row_id)
);
create index if not exists sync_tombstones_user_seq_idx
  on public.sync_tombstones (user_id, table_name, server_seq);
create index if not exists sync_tombstones_deleted_at_idx
  on public.sync_tombstones (deleted_at);

alter table public.sync_tombstones enable row level security;
drop policy if exists "owner read" on public.sync_tombstones;
create policy "owner read" on public.sync_tombstones for select to authenticated
  using (user_id = (select auth.uid()));
-- No insert/update/delete policy: only the triggers below (security definer)
-- and purge_sync_tombstones write here.
revoke insert, update, delete, truncate on public.sync_tombstones from anon, authenticated;

create or replace function public.sync_record_tombstone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Shared default categories (user_id null) are never synced as deletes.
  if old.user_id is null then
    return old;
  end if;
  insert into public.sync_tombstones (table_name, row_id, user_id, deleted_at, server_seq)
  values (tg_table_name, old.id, old.user_id, now(), nextval('public.sync_seq'))
  on conflict (table_name, row_id) do update
    set user_id    = excluded.user_id,
        deleted_at = excluded.deleted_at,
        server_seq = excluded.server_seq;
  return old;
end;
$$;
revoke all on function public.sync_record_tombstone() from public, anon, authenticated;

-- If a row is re-created under the same id (an old offline client re-uploading
-- it), the stale tombstone must go, or pulls would delete the live row.
create or replace function public.sync_clear_tombstone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.sync_tombstones
   where table_name = tg_table_name and row_id = new.id;
  return null;
end;
$$;
revoke all on function public.sync_clear_tombstone() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'recurring_transactions', 'transactions'] loop
    execute format('drop trigger if exists sync_stamp on public.%I', t);
    execute format(
      'create trigger sync_stamp before insert or update on public.%I
         for each row execute function public.sync_stamp()', t);

    execute format('drop trigger if exists sync_tombstone on public.%I', t);
    execute format(
      'create trigger sync_tombstone after delete on public.%I
         for each row execute function public.sync_record_tombstone()', t);

    execute format('drop trigger if exists sync_untombstone on public.%I', t);
    execute format(
      'create trigger sync_untombstone after insert on public.%I
         for each row execute function public.sync_clear_tombstone()', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------- sync_meta
-- Single row. purge_horizon = highest tombstone seq ever purged: a client
-- whose cursor is below it may have missed deletes and must resync from 0.
create table if not exists public.sync_meta (
  id             boolean primary key default true check (id),
  purge_horizon  bigint  not null default 0
);
insert into public.sync_meta (id) values (true) on conflict (id) do nothing;

alter table public.sync_meta enable row level security;
drop policy if exists "read meta" on public.sync_meta;
create policy "read meta" on public.sync_meta for select to authenticated using (true);
revoke insert, update, delete, truncate on public.sync_meta from anon, authenticated;

-- --------------------------------------------------------------- sync_pull
-- Returns one page (ordered by server_seq) of the caller's changed rows and
-- tombstones after p_since:
--   { rows: [...], tombstones: [{row_id, deleted_at, server_seq}, ...],
--     next_since, has_more, reset_required, purge_horizon }
-- Pass next_since back as p_since while has_more is true. If reset_required
-- is true, drop local data for that table and pull again from 0.
-- SECURITY INVOKER: RLS applies on top of the explicit user filter below.
create or replace function public.sync_pull(
  p_table text,
  p_since bigint default 0,
  p_limit int    default 500
)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  uid      uuid   := auth.uid();
  since    bigint := coalesce(p_since, 0);
  lim      int    := least(greatest(coalesce(p_limit, 500), 1), 1000);
  horizon  bigint;
  scope    text;
  rec      record;
  n        int    := 0;
  last_seq bigint;
  more     boolean := false;
  rws      jsonb[] := '{}';
  tbs      jsonb[] := '{}';
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_table is null
     or p_table <> all (array['profiles', 'categories', 'recurring_transactions', 'transactions']) then
    raise exception 'sync_pull: unknown table %', p_table using errcode = '22023';
  end if;

  select m.purge_horizon into horizon from public.sync_meta m where m.id;
  horizon := coalesce(horizon, 0);

  if since > 0 and since < horizon then
    return jsonb_build_object(
      'rows', '[]'::jsonb, 'tombstones', '[]'::jsonb, 'next_since', 0,
      'has_more', false, 'reset_required', true, 'purge_horizon', horizon);
  end if;

  -- p_table is whitelisted above, and quoted with %I besides.
  scope := case when p_table = 'categories'
                then 't.user_id = $1 or t.user_id is null'
                else 't.user_id = $1' end;

  for rec in execute format($q$
    with r as (
      select 'r'::text as k, t.server_seq as s, to_jsonb(t) as j
        from public.%1$I t
       where (%2$s) and t.server_seq > $2
       order by t.server_seq
       limit $3 + 1
    ), d as (
      select 'd'::text, x.server_seq,
             jsonb_build_object('row_id', x.row_id, 'deleted_at', x.deleted_at,
                                'server_seq', x.server_seq)
        from public.sync_tombstones x
       where x.table_name = $4 and x.user_id = $1 and x.server_seq > $2
       order by x.server_seq
       limit $3 + 1
    )
    select * from (select * from r union all select * from d) u
     order by s
     limit $3 + 1
  $q$, p_table, scope) using uid, since, lim, p_table
  loop
    n := n + 1;
    if n > lim then
      more := true;
      exit;
    end if;
    last_seq := rec.s;
    if rec.k = 'r' then rws := array_append(rws, rec.j);
    else tbs := array_append(tbs, rec.j);
    end if;
  end loop;

  return jsonb_build_object(
    'rows', to_jsonb(rws),
    'tombstones', to_jsonb(tbs),
    'next_since', coalesce(last_seq, since),
    'has_more', more,
    'reset_required', false,
    'purge_horizon', horizon);
end;
$$;
revoke all on function public.sync_pull(text, bigint, int) from public, anon;
grant execute on function public.sync_pull(text, bigint, int) to authenticated;

-- --------------------------------------------------- tombstone retention
-- Deletes tombstones older than p_days, remembers the highest purged seq in
-- sync_meta.purge_horizon, and drops tombstones of accounts that no longer
-- exist. Returns the number of aged tombstones removed. Not callable via API.
create or replace function public.purge_sync_tombstones(p_days int default 90)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  removed bigint;
  top_seq bigint;
begin
  with del as (
    delete from public.sync_tombstones
     where deleted_at < now() - make_interval(days => greatest(coalesce(p_days, 90), 0))
    returning server_seq
  )
  select count(*), max(server_seq) into removed, top_seq from del;

  if top_seq is not null then
    update public.sync_meta set purge_horizon = greatest(purge_horizon, top_seq) where id;
  end if;

  -- Tombstones left behind by deleted accounts are useless to anyone.
  delete from public.sync_tombstones x
   where not exists (select 1 from auth.users u where u.id = x.user_id);

  return removed;
end;
$$;
revoke all on function public.purge_sync_tombstones(int) from public, anon, authenticated;

-- Daily at 03:15 UTC, only if pg_cron can be used here. Any failure is turned
-- into a notice so the rest of the migration still applies; schedule it from
-- the dashboard (Integrations -> Cron) or an external cron if so.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.unschedule(jobid) from cron.job where jobname = 'purge-sync-tombstones';
      perform cron.schedule('purge-sync-tombstones', '15 3 * * *',
                            'select public.purge_sync_tombstones(90)');
    exception when others then
      raise notice 'pg_cron job not scheduled (%): run select public.purge_sync_tombstones(90) on a schedule yourself', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not available: run select public.purge_sync_tombstones(90) on a schedule yourself';
  end if;
end
$$;

-- ------------------------------------------------------------- delete_user
-- Same as 0001, plus: also clear the tombstones that the account's cascaded
-- deletes just wrote (they have no owner left to read them).
create or replace function public.delete_user()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = uid;
  delete from public.sync_tombstones where user_id = uid;
end;
$$;
revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;

insert into public.app_migrations (version) values ('0003_sync_v2')
on conflict (version) do nothing;

commit;

-- rollback (run by hand; loses tombstones, old clients are unaffected):
--   begin;
--   do $r$ begin
--     if exists (select 1 from pg_extension where extname = 'pg_cron') then
--       perform cron.unschedule(jobid) from cron.job where jobname = 'purge-sync-tombstones';
--     end if;
--   end $r$;
--   do $r$ declare t text; begin
--     foreach t in array array['profiles','categories','recurring_transactions','transactions'] loop
--       execute format('drop trigger if exists sync_stamp on public.%I', t);
--       execute format('drop trigger if exists sync_tombstone on public.%I', t);
--       execute format('drop trigger if exists sync_untombstone on public.%I', t);
--       execute format('drop index if exists public.%I', t || '_user_seq_idx');
--       execute format('alter table public.%I drop column if exists server_seq', t);
--     end loop;
--   end $r$;
--   drop function if exists public.sync_pull(text, bigint, int);
--   drop function if exists public.purge_sync_tombstones(int);
--   drop function if exists public.sync_stamp();
--   drop function if exists public.sync_record_tombstone();
--   drop function if exists public.sync_clear_tombstone();
--   drop table if exists public.sync_tombstones;
--   drop table if exists public.sync_meta;
--   drop sequence if exists public.sync_seq;
--   -- restore the 0001 delete_user(): re-run its "delete_user" section.
--   delete from public.app_migrations where version = '0003_sync_v2';
--   commit;
