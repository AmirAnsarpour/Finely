-- Finely lives entirely in its own schema because AmirPersonal hosts other apps.
-- Do not add Finely tables, functions, or policies to public.
create schema if not exists finely;

grant usage on schema finely to authenticated, service_role;

create or replace function finely.set_updated_at()
returns trigger
language plpgsql
set search_path = finely, pg_temp
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists finely.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  currency_code text not null default 'IRT' check (char_length(currency_code) between 3 and 8),
  locale text not null default 'fa-IR',
  calendar_type text not null default 'jalali' check (calendar_type in ('gregorian', 'jalali')),
  week_start_day smallint not null default 6 check (week_start_day in (0, 1, 6)),
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  account_type text not null default 'bank' check (account_type in ('bank', 'cash', 'wallet', 'credit', 'other')),
  color text not null default '#ffffff' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  opening_balance bigint not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  category_type text not null check (category_type in ('income', 'expense')),
  color text not null default '#ffffff' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, name, category_type)
);

create table if not exists finely.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('income', 'expense', 'transfer')),
  amount bigint not null check (amount > 0),
  occurred_on date not null default current_date,
  category_id uuid references finely.categories(id) on delete set null,
  account_id uuid references finely.accounts(id) on delete set null,
  to_account_id uuid references finely.accounts(id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  tags text[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (
    (transaction_type in ('income', 'expense') and to_account_id is null)
    or (transaction_type = 'transfer' and category_id is null and account_id is not null and to_account_id is not null and account_id <> to_account_id)
  )
);

create table if not exists finely.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references finely.categories(id) on delete cascade,
  monthly_limit bigint not null check (monthly_limit > 0),
  rollover boolean not null default false,
  starts_on date not null default current_date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, category_id)
);

create table if not exists finely.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  target_amount bigint not null check (target_amount > 0),
  target_date date,
  color text not null default '#ffffff' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text,
  note text not null default '' check (char_length(note) <= 1000),
  archived_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references finely.goals(id) on delete cascade,
  amount bigint not null check (amount > 0),
  occurred_on date not null default current_date,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  creditor text,
  total_amount bigint check (total_amount > 0),
  monthly_amount bigint not null check (monthly_amount > 0),
  total_installments integer not null check (total_installments > 0),
  start_on date not null,
  note text not null default '' check (char_length(note) <= 1000),
  color text not null default '#ffffff' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists finely.installment_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  installment_id uuid not null references finely.installments(id) on delete cascade,
  installment_number integer not null check (installment_number > 0),
  due_on date not null,
  amount bigint not null check (amount > 0),
  paid_on date,
  created_at timestamptz not null default timezone('utc', now()),
  unique (installment_id, installment_number)
);

create table if not exists finely.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_type text not null check (asset_type in ('crypto', 'gold', 'fiat', 'other')),
  asset_code text not null check (char_length(trim(asset_code)) between 1 and 30),
  asset_name text not null check (char_length(trim(asset_name)) between 1 and 100),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, asset_type, asset_code)
);

create table if not exists finely.investment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  investment_id uuid not null references finely.investments(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('buy', 'sell')),
  quantity numeric(30, 12) not null check (quantity > 0),
  amount_paid bigint check (amount_paid >= 0),
  occurred_on date not null default current_date,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists accounts_user_id_idx on finely.accounts(user_id);
create index if not exists categories_user_id_idx on finely.categories(user_id);
create index if not exists transactions_user_date_idx on finely.transactions(user_id, occurred_on desc);
create index if not exists transactions_user_category_idx on finely.transactions(user_id, category_id);
create index if not exists goals_user_id_idx on finely.goals(user_id);
create index if not exists installment_payments_user_due_idx on finely.installment_payments(user_id, due_on);
create index if not exists investment_transactions_user_investment_idx on finely.investment_transactions(user_id, investment_id);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'user_settings', 'accounts', 'categories', 'transactions', 'budgets',
    'goals', 'goal_contributions', 'installments', 'installment_payments',
    'investments', 'investment_transactions'
  ] loop
    execute format('alter table finely.%I enable row level security', table_name);
    execute format('grant select, insert, update, delete on finely.%I to authenticated', table_name);
    execute format('create policy %I on finely.%I for select to authenticated using ((select auth.uid()) = %I)', 'finely_select_own_' || table_name, table_name, case when table_name = 'profiles' then 'id' else 'user_id' end);
    execute format('create policy %I on finely.%I for insert to authenticated with check ((select auth.uid()) = %I)', 'finely_insert_own_' || table_name, table_name, case when table_name = 'profiles' then 'id' else 'user_id' end);
    execute format('create policy %I on finely.%I for update to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)', 'finely_update_own_' || table_name, table_name, case when table_name = 'profiles' then 'id' else 'user_id' end, case when table_name = 'profiles' then 'id' else 'user_id' end);
    execute format('create policy %I on finely.%I for delete to authenticated using ((select auth.uid()) = %I)', 'finely_delete_own_' || table_name, table_name, case when table_name = 'profiles' then 'id' else 'user_id' end);
  end loop;
end;
$$;

create trigger profiles_updated_at before update on finely.profiles for each row execute function finely.set_updated_at();
create trigger user_settings_updated_at before update on finely.user_settings for each row execute function finely.set_updated_at();
create trigger accounts_updated_at before update on finely.accounts for each row execute function finely.set_updated_at();
create trigger categories_updated_at before update on finely.categories for each row execute function finely.set_updated_at();
create trigger transactions_updated_at before update on finely.transactions for each row execute function finely.set_updated_at();
create trigger budgets_updated_at before update on finely.budgets for each row execute function finely.set_updated_at();
create trigger goals_updated_at before update on finely.goals for each row execute function finely.set_updated_at();
create trigger installments_updated_at before update on finely.installments for each row execute function finely.set_updated_at();
create trigger investments_updated_at before update on finely.investments for each row execute function finely.set_updated_at();
