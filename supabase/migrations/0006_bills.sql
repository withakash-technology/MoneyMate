-- 0006: bills & reminders.
--
--   * recurring_transactions.remind_days_before int null  (null = no reminder)
--   * recurring_transactions.auto_post boolean not null default true
--     (false = remind only, do not auto-create the transaction)
--   * recurring_transactions.frequency also allows 'yearly'
--
-- Backward compatible: 1.6.x / 2.0 clients never send the new columns, so the
-- defaults apply (no reminder, auto-post on) and they keep working unchanged.
--
-- Safe to re-run: a second run changes nothing.

begin;

alter table public.recurring_transactions
  add column if not exists remind_days_before integer;
alter table public.recurring_transactions
  add column if not exists auto_post boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'recurring_remind_days_check'
       and conrelid = 'public.recurring_transactions'::regclass
  ) then
    alter table public.recurring_transactions
      add constraint recurring_remind_days_check
      check (remind_days_before is null or remind_days_before >= 0);
  end if;
end
$$;

-- Widen the frequency check. The 0001 constraint has an auto-generated name,
-- so find it by what it checks; skip when 'yearly' is already allowed.
do $$
declare c record;
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.recurring_transactions'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%frequency%'
       and pg_get_constraintdef(oid) like '%yearly%'
  ) then
    return;
  end if;
  for c in
    select conname from pg_constraint
     where conrelid = 'public.recurring_transactions'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%frequency%'
  loop
    execute format('alter table public.recurring_transactions drop constraint %I', c.conname);
  end loop;
  alter table public.recurring_transactions
    add constraint recurring_transactions_frequency_check
    check (frequency in ('daily', 'weekly', 'monthly', 'yearly'));
end
$$;

insert into public.app_migrations (version) values ('0006_bills')
on conflict (version) do nothing;

commit;

-- rollback (run by hand; fails if any row already uses 'yearly' - fix those first):
--   begin;
--   alter table public.recurring_transactions drop constraint if exists recurring_transactions_frequency_check;
--   alter table public.recurring_transactions
--     add constraint recurring_transactions_frequency_check
--     check (frequency in ('daily', 'weekly', 'monthly'));
--   alter table public.recurring_transactions drop constraint if exists recurring_remind_days_check;
--   alter table public.recurring_transactions drop column if exists auto_post;
--   alter table public.recurring_transactions drop column if exists remind_days_before;
--   delete from public.app_migrations where version = '0006_bills';
--   commit;
