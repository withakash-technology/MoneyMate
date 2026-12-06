-- 0008: debts (people + debt_entries).
--
--   * public.people and public.debt_entries (mirror lib/db/tables.js), RLS
--     owner-all, indexes, and the sync_stamp / tombstone triggers
--   * debt_entries.wallet_id -> wallets (on delete set null),
--     person_id -> people (on delete cascade)
--   * sync_tombstones + sync_pull whitelists end as: profiles, categories,
--     wallets, people, recurring_transactions, transactions, debt_entries
--
-- Requires 0007 (wallets). Backward compatible: older clients never touch
-- these tables or ask sync_pull for them.
--
-- Safe to re-run: a second run changes nothing.

begin;

create table if not exists public.people (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  name        text not null,
  phone       text,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  server_seq  bigint not null
);

create table if not exists public.debt_entries (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  person_id   uuid not null references public.people (id) on delete cascade,
  wallet_id   uuid references public.wallets (id) on delete set null,
  kind        text not null check (kind in ('lent', 'borrowed', 'got_back', 'paid_back')),
  amount      numeric(14,2) not null check (amount >= 0),
  note        text,
  entry_date  timestamptz not null default now(),
  due_date    timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  server_seq  bigint not null
);

create index if not exists people_user_seq_idx        on public.people (user_id, server_seq);
create index if not exists people_profile_idx         on public.people (profile_id);
create index if not exists debt_entries_user_seq_idx  on public.debt_entries (user_id, server_seq);
create index if not exists debt_entries_profile_idx   on public.debt_entries (profile_id);
create index if not exists debt_entries_person_idx    on public.debt_entries (person_id);
create index if not exists debt_entries_wallet_idx    on public.debt_entries (wallet_id);

-- RLS + stamp / tombstone triggers.
do $$
declare t text;
begin
  foreach t in array array['people', 'debt_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner all" on public.%I', t);
    execute format(
      'create policy "owner all" on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);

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

-- ------------------------------------------------- tombstones + sync_pull
-- Widen the tombstone table whitelist (the 0003 check has an auto-generated
-- name, so find it by what it checks). Skipped when already up to date.
do $$
declare c record;
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.sync_tombstones'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%table_name%'
       and pg_get_constraintdef(oid) like '%debt_entries%'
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
    check (table_name in ('profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries'));
end
$$;

-- Final whitelist (security invoker, strictly scoped to auth.uid()).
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
     or p_table <> all (array['profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries']) then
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

insert into public.app_migrations (version) values ('0008_debts')
on conflict (version) do nothing;

commit;

-- rollback (run by hand; drops all debt data):
--   begin;
--   drop table if exists public.debt_entries;
--   drop table if exists public.people;
--   delete from public.sync_tombstones where table_name in ('people', 'debt_entries');
--   alter table public.sync_tombstones drop constraint if exists sync_tombstones_table_name_check;
--   alter table public.sync_tombstones add constraint sync_tombstones_table_name_check
--     check (table_name in ('profiles', 'categories', 'recurring_transactions', 'transactions', 'wallets'));
--   -- restore the 0007 sync_pull: re-run its "sync_pull" section.
--   delete from public.app_migrations where version = '0008_debts';
--   commit;
