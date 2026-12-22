-- 0009: tool_items, one table for the daily-use tools.
--
--   * public.tool_items (mirrors lib/db/tables.js), RLS owner-all, index, and
--     the sync_stamp / tombstone triggers
--   * account-wide: no profile_id; rows go when the user is deleted
--   * sync_tombstones + sync_pull whitelists gain tool_items
--
-- Requires 0008. Backward compatible: older clients never ask for this table.
-- Safe to re-run: a second run changes nothing.

begin;

create table if not exists public.tool_items (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (char_length(kind) between 1 and 60),
  title       text not null default '',
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 65536),
  due_date    timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  server_seq  bigint not null
);

create index if not exists tool_items_user_seq_idx on public.tool_items (user_id, server_seq);

alter table public.tool_items enable row level security;
drop policy if exists "owner all" on public.tool_items;
create policy "owner all" on public.tool_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.tool_items to authenticated;

drop trigger if exists sync_stamp on public.tool_items;
create trigger sync_stamp before insert or update on public.tool_items
  for each row execute function public.sync_stamp();
drop trigger if exists sync_tombstone on public.tool_items;
create trigger sync_tombstone after delete on public.tool_items
  for each row execute function public.sync_record_tombstone();
drop trigger if exists sync_untombstone on public.tool_items;
create trigger sync_untombstone after insert on public.tool_items
  for each row execute function public.sync_clear_tombstone();

-- ------------------------------------------------- tombstones + sync_pull
do $$
declare c record;
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.sync_tombstones'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%table_name%'
       and pg_get_constraintdef(oid) like '%tool_items%'
  ) then
    return;
  end if;
  for c in
    select conname from pg_constraint
     where conrelid = 'public.sync_tombstones'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%table_name%'
  loop
    execute format('alter table public.sync_tombstones drop constraint %I', c.conname);
  end loop;
  alter table public.sync_tombstones
    add constraint sync_tombstones_table_name_check
    check (table_name in ('profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries', 'tool_items'));
end
$$;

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
     or p_table <> all (array['profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries', 'tool_items']) then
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

insert into public.app_migrations (version) values ('0009_tool_items')
on conflict (version) do nothing;

notify pgrst, 'reload schema';

commit;

-- rollback (run by hand; drops all tool data):
--   begin;
--   drop table if exists public.tool_items;
--   delete from public.sync_tombstones where table_name = 'tool_items';
--   -- restore the 0008 constraint and sync_pull: re-run 0008.
--   delete from public.app_migrations where version = '0009_tool_items';
--   commit;
