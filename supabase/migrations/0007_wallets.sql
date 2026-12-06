-- 0007: wallets.
--
--   * public.wallets (mirrors lib/db/tables.js), RLS owner-all, indexes, and the
--     same sync_stamp / tombstone triggers 0003 attaches to the other tables
--   * transactions.wallet_id / to_wallet_id (-> wallets, on delete set null) and
--     transactions.source_ref (e.g. SMS import key) with a partial UNIQUE index
--     on (user_id, source_ref) so a re-imported message is rejected (23505)
--   * transactions.type also allows 'transfer'
--   * default category 'Fees & Charges' (shared, user_id null)
--   * sync_tombstones whitelist + sync_pull whitelist now include wallets
--
-- Backward compatible: older clients never send the new columns (all nullable)
-- and still only pull the tables they know.
--
-- Safe to re-run: a second run changes nothing.

begin;

create table if not exists public.wallets (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  profile_id        uuid not null references public.profiles (id) on delete cascade,
  name              text not null,
  kind              text not null default 'cash'
                      check (kind in ('cash', 'bkash', 'nagad', 'rocket', 'bank', 'card', 'other')),
  icon              text,
  color             text,
  opening_balance   numeric(14,2) not null default 0,
  fee_pct           numeric check (fee_pct is null or (fee_pct >= 0 and fee_pct <= 100)),
  is_default        boolean not null default false,
  is_archived       boolean not null default false,
  sort_order        integer not null default 0,
  currency          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  server_seq        bigint not null
);

create index if not exists wallets_user_seq_idx on public.wallets (user_id, server_seq);
create index if not exists wallets_profile_idx  on public.wallets (profile_id);

-- RLS + stamp / tombstone triggers.
do $$
declare t text;
begin
  foreach t in array array['wallets'] loop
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

-- ------------------------------------------------------------ transactions
alter table public.transactions
  add column if not exists wallet_id    uuid references public.wallets (id) on delete set null;
alter table public.transactions
  add column if not exists to_wallet_id uuid references public.wallets (id) on delete set null;
alter table public.transactions
  add column if not exists source_ref   text;

create index if not exists transactions_wallet_idx    on public.transactions (wallet_id);
create index if not exists transactions_to_wallet_idx on public.transactions (to_wallet_id);
create unique index if not exists transactions_user_source_ref_uidx
  on public.transactions (user_id, source_ref) where source_ref is not null;

-- type may now be 'transfer'. The 0001 check has an auto-generated name, so
-- find it by what it checks; skip when 'transfer' is already allowed.
do $$
declare c record;
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.transactions'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%type%'
       and pg_get_constraintdef(oid) like '%transfer%'
  ) then
    return;
  end if;
  for c in
    select conname from pg_constraint
     where conrelid = 'public.transactions'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%(type = ANY%'
  loop
    execute format('alter table public.transactions drop constraint %I', c.conname);
  end loop;
  alter table public.transactions
    add constraint transactions_type_check
    check (type in ('expense', 'income', 'transfer'));
end
$$;

-- --------------------------------------------------------- default category
insert into public.categories (id, user_id, name, icon, color, type, is_default) values
  ('00000000-0000-0000-0001-000000000010', null, 'Fees & Charges', 'receipt-outline', '#94A3B8', 'expense', true)
on conflict (id) do nothing;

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
       and pg_get_constraintdef(oid) like '%wallets%'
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
    check (table_name in ('profiles', 'categories', 'recurring_transactions', 'transactions', 'wallets'));
end
$$;

-- Same function as 0003 with wallets whitelisted (security invoker, scoped to
-- auth.uid()). 0008 replaces it again with the final list.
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
     or p_table <> all (array['profiles', 'categories', 'wallets', 'recurring_transactions', 'transactions']) then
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

insert into public.app_migrations (version) values ('0007_wallets')
on conflict (version) do nothing;

commit;

-- rollback (run by hand; drops all wallet data. Roll 0008 back first, and
-- delete transfer rows before restoring the old type check):
--   begin;
--   delete from public.transactions where type = 'transfer';
--   drop index if exists public.transactions_user_source_ref_uidx;
--   drop index if exists public.transactions_wallet_idx;
--   drop index if exists public.transactions_to_wallet_idx;
--   alter table public.transactions drop column if exists to_wallet_id;
--   alter table public.transactions drop column if exists wallet_id;
--   alter table public.transactions drop column if exists source_ref;
--   alter table public.transactions drop constraint if exists transactions_type_check;
--   alter table public.transactions
--     add constraint transactions_type_check check (type in ('expense', 'income'));
--   drop table if exists public.wallets;
--   delete from public.sync_tombstones where table_name = 'wallets';
--   alter table public.sync_tombstones drop constraint if exists sync_tombstones_table_name_check;
--   alter table public.sync_tombstones add constraint sync_tombstones_table_name_check
--     check (table_name in ('profiles', 'categories', 'recurring_transactions', 'transactions'));
--   -- restore the 0003 sync_pull: re-run its "sync_pull" section.
--   delete from public.categories where id = '00000000-0000-0000-0001-000000000010';
--   delete from public.app_migrations where version = '0007_wallets';
--   commit;
