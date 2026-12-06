-- MoneyMate base schema (fresh project).
--
-- Derived from what the app actually reads and writes (lib/syncManager.js,
-- context/DataContext.js). It already contains everything the older patch
-- files in supabase/ add (profile modes, timestamptz dates, no legacy
-- transactions.date column, delete_user, app_versions), so on a NEW project
-- run only this file. The patch files are for the original project.
--
-- Safe to re-run: every statement is idempotent.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id              uuid primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,
  name            text not null,
  icon            text,
  color           text,
  monthly_budget  numeric not null default 0 check (monthly_budget >= 0),
  alert_threshold integer not null default 80 check (alert_threshold between 1 and 100),
  is_default      boolean not null default false,
  mode            text not null default 'salary' check (mode in ('salary', 'expense_only')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- -------------------------------------------------------------- categories
-- user_id IS NULL rows are the shared default categories: readable by
-- everyone, writable by nobody through the API (see policies below).
create table if not exists public.categories (
  id          uuid primary key,
  user_id     uuid references auth.users (id) on delete cascade,
  profile_id  uuid references public.profiles (id) on delete cascade,
  name        text not null,
  icon        text,
  color       text,
  type        text not null check (type in ('expense', 'income')),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ------------------------------------------------- recurring_transactions
create table if not exists public.recurring_transactions (
  id             uuid primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  profile_id     uuid references public.profiles (id) on delete cascade,
  category_id    uuid references public.categories (id) on delete set null,
  type           text not null check (type in ('expense', 'income')),
  amount         numeric not null check (amount >= 0),
  title          text,
  note           text,
  frequency      text not null default 'monthly' check (frequency in ('daily', 'weekly', 'monthly')),
  start_date     timestamptz not null,
  next_due_date  timestamptz not null,
  end_date       timestamptz,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ------------------------------------------------------------ transactions
-- created_at is the user-visible transaction time (the old `date` column is
-- gone), so the client supplies it.
create table if not exists public.transactions (
  id            uuid primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  profile_id    uuid references public.profiles (id) on delete cascade,
  category_id   uuid references public.categories (id) on delete set null,
  recurring_id  uuid references public.recurring_transactions (id) on delete set null,
  type          text not null check (type in ('expense', 'income')),
  amount        numeric not null check (amount >= 0),
  title         text not null default '',
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------ user_settings
-- One row per user (user_id is the key; the app upserts on it).
create table if not exists public.user_settings (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  currency         text not null default 'BDT',
  monthly_budget   numeric not null default 0,
  alert_threshold  integer not null default 80,
  name             text,
  birth_date       date,
  mobile_number    text,
  updated_at       timestamptz not null default now()
);

-- ------------------------------------------------------------- app_versions
create table if not exists public.app_versions (
  platform       text primary key,
  version_name   text not null,
  version_code   integer not null,
  apk_url        text,
  release_notes  text,
  mandatory      boolean not null default false,
  released_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------- indexes
create index if not exists profiles_user_idx          on public.profiles (user_id);
create index if not exists categories_user_idx        on public.categories (user_id);
create index if not exists categories_profile_idx     on public.categories (profile_id);
create index if not exists recurring_user_idx         on public.recurring_transactions (user_id);
create index if not exists recurring_profile_idx      on public.recurring_transactions (profile_id);
create index if not exists transactions_user_time_idx on public.transactions (user_id, created_at desc);
create index if not exists transactions_profile_idx   on public.transactions (profile_id);
create index if not exists transactions_category_idx  on public.transactions (category_id);
create index if not exists transactions_recurring_idx on public.transactions (recurring_id);

-- ---------------------------------------------------- row level security
alter table public.profiles               enable row level security;
alter table public.categories             enable row level security;
alter table public.recurring_transactions enable row level security;
alter table public.transactions           enable row level security;
alter table public.user_settings          enable row level security;
alter table public.app_versions           enable row level security;

-- Owner-only tables: a user can do anything to their own rows and nothing else.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'recurring_transactions', 'transactions'] loop
    execute format('drop policy if exists "owner all" on public.%I', t);
    execute format(
      'create policy "owner all" on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
  end loop;
end
$$;

drop policy if exists "owner all" on public.user_settings;
create policy "owner all" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Categories: everyone signed in can READ the shared defaults (user_id null)
-- plus their own; only their own can be created, changed or deleted.
drop policy if exists "read defaults and own" on public.categories;
create policy "read defaults and own" on public.categories for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));

drop policy if exists "insert own" on public.categories;
create policy "insert own" on public.categories for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "update own" on public.categories;
create policy "update own" on public.categories for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "delete own" on public.categories;
create policy "delete own" on public.categories for delete to authenticated
  using (user_id = (select auth.uid()));

-- App version info is public (the update check also runs before sign-in).
drop policy if exists "anyone reads app_versions" on public.app_versions;
create policy "anyone reads app_versions" on public.app_versions for select
  to anon, authenticated using (true);

-- --------------------------------------------- shared default categories
-- Fixed ids: the app seeds the same ones locally and never uploads them.
insert into public.categories (id, user_id, name, icon, color, type, is_default) values
  ('00000000-0000-0000-0001-000000000001', null, 'Food & Drinks', 'fast-food-outline',   '#EF4444', 'expense', true),
  ('00000000-0000-0000-0001-000000000002', null, 'Groceries',     'cart-outline',        '#F59E0B', 'expense', true),
  ('00000000-0000-0000-0001-000000000003', null, 'Transport',     'car-outline',         '#3B82F6', 'expense', true),
  ('00000000-0000-0000-0001-000000000004', null, 'Shopping',      'bag-handle-outline',  '#EC4899', 'expense', true),
  ('00000000-0000-0000-0001-000000000005', null, 'Bills',         'flash-outline',       '#F59E0B', 'expense', true),
  ('00000000-0000-0000-0001-000000000006', null, 'Entertainment', 'film-outline',        '#8B5CF6', 'expense', true),
  ('00000000-0000-0000-0001-000000000007', null, 'Health',        'medkit-outline',      '#2CB67D', 'expense', true),
  ('00000000-0000-0000-0001-000000000008', null, 'Education',     'school-outline',      '#06B6D4', 'expense', true),
  ('00000000-0000-0000-0001-000000000009', null, 'Other',         'pricetag-outline',    '#6B7280', 'expense', true),
  ('00000000-0000-0000-0002-000000000001', null, 'Salary',        'briefcase-outline',   '#2CB67D', 'income',  true),
  ('00000000-0000-0000-0002-000000000002', null, 'Freelance',     'construct-outline',   '#7F5AF0', 'income',  true),
  ('00000000-0000-0000-0002-000000000003', null, 'Investment',    'trending-up-outline', '#06B6D4', 'income',  true),
  ('00000000-0000-0000-0002-000000000004', null, 'Gift',          'gift-outline',        '#EC4899', 'income',  true),
  ('00000000-0000-0000-0002-000000000005', null, 'Business',      'business-outline',    '#F59E0B', 'income',  true),
  ('00000000-0000-0000-0002-000000000006', null, 'Other',         'cash-outline',        '#6B7280', 'income',  true)
on conflict (id) do nothing;

-- --------------------------------------------------------------- delete_user
-- Lets a signed-in user delete their own auth account (Settings → Delete my
-- data). Everything they own cascades away with the auth row.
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
end;
$$;

revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;
