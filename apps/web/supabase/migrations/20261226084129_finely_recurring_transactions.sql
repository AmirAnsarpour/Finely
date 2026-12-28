-- 1. A rule such as rent, salary or a subscription. Its occurrences are counted from start_on, so a rule on the 31st returns to the 31st after a shorter month.
-- next_on is the first occurrence that has been neither recorded nor skipped.
create table finely.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('income', 'expense', 'transfer')),
  amount bigint not null check (amount > 0),
  category_id uuid references finely.categories(id) on delete set null,
  account_id uuid references finely.accounts(id) on delete set null,
  to_account_id uuid references finely.accounts(id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  tags text[] not null default '{}',
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  calendar_type text not null default 'jalali' check (calendar_type in ('gregorian', 'jalali')),
  start_on date not null,
  next_on date not null check (next_on >= start_on),
  end_on date,
  auto boolean not null default true,
  paused boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- An account of a transfer may be missing here (it was deleted): the rule then waits for the user to pick another one.
  check (
    (transaction_type in ('income', 'expense') and to_account_id is null)
    or (transaction_type = 'transfer' and category_id is null and (account_id is null or to_account_id is null or account_id <> to_account_id))
  )
);

create index recurring_transactions_user_id_idx on finely.recurring_transactions(user_id);
create index recurring_transactions_category_id_idx on finely.recurring_transactions(category_id);
create index recurring_transactions_account_id_idx on finely.recurring_transactions(account_id);
create index recurring_transactions_to_account_id_idx on finely.recurring_transactions(to_account_id);
create trigger recurring_transactions_updated_at before update on finely.recurring_transactions for each row execute function finely.set_updated_at();

alter table finely.recurring_transactions enable row level security;
grant select, insert, update, delete on finely.recurring_transactions to authenticated;
create policy finely_select_own_recurring_transactions on finely.recurring_transactions for select to authenticated using ((select auth.uid()) = user_id);
create policy finely_insert_own_recurring_transactions on finely.recurring_transactions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy finely_update_own_recurring_transactions on finely.recurring_transactions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy finely_delete_own_recurring_transactions on finely.recurring_transactions for delete to authenticated using ((select auth.uid()) = user_id);
create policy finely_active_session_recurring_transactions on finely.recurring_transactions as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()));

-- 2. Which occurrence a transaction stands for. Two open tabs or devices can both try to record it; only one row can exist.
alter table finely.transactions
  add column recurring_id uuid references finely.recurring_transactions(id) on delete set null,
  add column recurring_on date;
create unique index transactions_recurring_occurrence_key on finely.transactions(recurring_id, recurring_on);

notify pgrst, 'reload schema';
