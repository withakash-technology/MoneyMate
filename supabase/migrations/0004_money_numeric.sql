-- 0004: money columns to numeric(14,2).
--
-- transactions.amount, recurring_transactions.amount,
-- profiles.monthly_budget, user_settings.monthly_budget.
--
-- STEP 1 - review: this query is read-only. It lists every value that has more
-- than 2 decimals; converting ROUNDS them to 2 decimals (half away from zero).
-- It also lists anything too large for 12 integer digits (the conversion would
-- fail on those). Expect zero rows; run this alone first if you want to look.
select 'transactions' as tbl, id, 'amount' as col, amount as value
  from public.transactions where amount <> round(amount, 2) or abs(amount) >= 1e12
union all
select 'recurring_transactions', id, 'amount', amount
  from public.recurring_transactions where amount <> round(amount, 2) or abs(amount) >= 1e12
union all
select 'profiles', id, 'monthly_budget', monthly_budget
  from public.profiles where monthly_budget <> round(monthly_budget, 2) or abs(monthly_budget) >= 1e12
union all
select 'user_settings', user_id, 'monthly_budget', monthly_budget
  from public.user_settings where monthly_budget <> round(monthly_budget, 2) or abs(monthly_budget) >= 1e12;

-- STEP 2 - convert. Safe to re-run: columns that are already numeric(14,2) are
-- skipped. The old client keeps sending JS numbers; Postgres rounds them to 2
-- decimals on insert (0.1 + 0.2 arrives as 0.30000000000000004 -> 0.30).
-- The conversion rewrites the table without firing triggers, so server_seq
-- and updated_at of rounded rows do not move; other devices keep their old
-- local value until the row is next edited.
begin;

do $$
declare
  c record;
  bad bigint;
begin
  for c in
    select * from (values
      ('transactions', 'amount'),
      ('recurring_transactions', 'amount'),
      ('profiles', 'monthly_budget'),
      ('user_settings', 'monthly_budget')
    ) v(tbl, col)
  loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = c.tbl and column_name = c.col
         and data_type = 'numeric' and numeric_precision = 14 and numeric_scale = 2
    ) then
      execute format('select count(*) from public.%I where %I <> round(%I, 2)', c.tbl, c.col, c.col)
        into bad;
      if bad > 0 then
        raise notice '%.%: rounding % row(s) to 2 decimals', c.tbl, c.col, bad;
      end if;
      execute format('alter table public.%I alter column %I type numeric(14,2)', c.tbl, c.col);
    end if;
  end loop;
end
$$;

insert into public.app_migrations (version) values ('0004_money_numeric')
on conflict (version) do nothing;

commit;

-- rollback (lossless: numeric(14,2) -> numeric; rounded values stay rounded):
--   begin;
--   alter table public.transactions           alter column amount         type numeric;
--   alter table public.recurring_transactions alter column amount         type numeric;
--   alter table public.profiles               alter column monthly_budget type numeric;
--   alter table public.user_settings          alter column monthly_budget type numeric;
--   delete from public.app_migrations where version = '0004_money_numeric';
--   commit;
