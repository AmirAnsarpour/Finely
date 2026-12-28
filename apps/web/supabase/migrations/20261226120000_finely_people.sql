-- Money between the user and other people. What is left is always counted from the entries, so a debt can be settled in pieces.
create table finely.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 1000),
  color text not null default '#257de0' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, name)
);

-- 'gave' is money that went from the user to the person (a loan, or paying one back); 'got' is money that came from them.
-- With an account, the entry also moves that account's balance. It is never income or expense.
create table finely.person_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references finely.people(id) on delete cascade,
  direction text not null check (direction in ('gave', 'got')),
  amount bigint not null check (amount > 0),
  occurred_on date not null default current_date,
  due_on date,
  account_id uuid references finely.accounts(id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index person_entries_user_person_idx on finely.person_entries(user_id, person_id);
create index person_entries_person_id_idx on finely.person_entries(person_id);
create index person_entries_account_id_idx on finely.person_entries(account_id);

create trigger people_updated_at before update on finely.people for each row execute function finely.set_updated_at();
create trigger person_entries_updated_at before update on finely.person_entries for each row execute function finely.set_updated_at();

do $$
declare table_name text;
begin
  foreach table_name in array array['people', 'person_entries'] loop
    execute format('alter table finely.%I enable row level security', table_name);
    execute format('grant select, insert, update, delete on finely.%I to authenticated', table_name);
    execute format('create policy %I on finely.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', 'finely_own_' || table_name, table_name);
    execute format('create policy %I on finely.%I as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()))', 'finely_active_session_' || table_name, table_name);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
