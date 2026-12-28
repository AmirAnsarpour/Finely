-- Cheques, one purchase over several categories, categories inside categories, and bank messages sent by the user's own phone.

-- 1. A category may belong to another one: one level deep, and only under the same type.
alter table finely.categories add column parent_id uuid references finely.categories(id) on delete set null;
create index categories_parent_id_idx on finely.categories(parent_id) where parent_id is not null;
create function finely.finely_check_parent()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id
    or not exists (select 1 from finely.categories p where p.id = new.parent_id and p.user_id = new.user_id and p.category_type = new.category_type and p.parent_id is null)
    or exists (select 1 from finely.categories c where c.parent_id = new.id) then raise exception 'finely: wrong parent category' using errcode = 'FN007'; end if;
  return new;
end;
$$;
create trigger categories_check_parent before insert or update of parent_id, category_type on finely.categories for each row execute function finely.finely_check_parent();

-- 2. The parts of one purchase are ordinary transactions that carry the same split_id, so every sum, budget and filter counts them as they are.
alter table finely.transactions add column split_id uuid;
create index transactions_split_id_idx on finely.transactions(split_id) where split_id is not null;

-- 3. Cheques. 'paid' was written by the user, 'received' was given to them. Money only moves when one is cleared: that records a transaction.
create table finely.cheques (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('paid', 'received')),
  amount bigint not null check (amount > 0),
  due_on date not null,
  party text not null default '' check (char_length(party) <= 100),
  bank text not null default '' check (char_length(bank) <= 60),
  number text not null default '' check (char_length(number) <= 40),
  account_id uuid references finely.accounts(id) on delete set null,
  category_id uuid references finely.categories(id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'cleared', 'bounced')),
  settled_on date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check ((status = 'cleared') = (settled_on is not null))
);
create index cheques_user_due_idx on finely.cheques(user_id, due_on);
create index cheques_account_id_idx on finely.cheques(account_id);
create index cheques_category_id_idx on finely.cheques(category_id);
create trigger cheques_updated_at before update on finely.cheques for each row execute function finely.set_updated_at();
create trigger cheques_limit_rows after insert on finely.cheques referencing new table as fresh for each statement execute function finely.finely_limit_rows('3000', 'user_id');

-- 4. What was read from bank messages and waits for the user's yes. The message itself is never stored.
-- The id comes from the message, so the same one sent twice is one row. Rows that are done stay a week for the same reason.
create table finely.inbox (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('income', 'expense')),
  amount bigint not null check (amount > 0),
  occurred_on date not null,
  account text check (account ~ '^[0-9]{4}$'),
  balance bigint,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
create index inbox_user_id_idx on finely.inbox(user_id, created_at desc);
-- The key the phone sends along. Only its hash is kept: it can add to the inbox and do nothing else.
create table finely.inbox_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

do $$
declare entry record;
begin
  for entry in select * from (values ('cheques', 'select, insert, update, delete'), ('inbox', 'select, update (settled_at), delete'), ('inbox_keys', 'select (user_id, created_at, used_at), delete')) as t(name, rights) loop
    execute format('alter table finely.%I enable row level security', entry.name);
    execute format('grant %s on finely.%I to authenticated', entry.rights, entry.name);
    execute format('create policy %I on finely.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', 'finely_own_' || entry.name, entry.name);
    execute format('create policy %I on finely.%I as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()))', 'finely_active_session_' || entry.name, entry.name);
    execute format('create trigger %I before insert or update or delete on finely.%I for each statement execute function finely.finely_count_write()', entry.name || '_count_write', entry.name);
  end loop;
end;
$$;
grant select on finely.cheques to service_role;

-- A new key replaces the old one, which stops working at once. It is shown to the user this one time.
create function finely.finely_new_inbox_key()
returns text language plpgsql security definer set search_path = '' as $$
declare fresh text = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null or not finely.finely_session_active() then raise exception 'finely: no session' using errcode = '42501'; end if;
  insert into finely.inbox_keys as k (user_id, hash) values (auth.uid(), encode(sha256(convert_to(fresh, 'UTF8')), 'hex'))
  on conflict (user_id) do update set hash = excluded.hash, created_at = now(), used_at = null;
  return fresh;
end;
$$;

-- Called by the server with what it read from a message. False means nobody has this key.
create function finely.finely_receive(p_key text, p_id uuid, p_type text, p_amount bigint, p_on date, p_account text, p_balance bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  update finely.inbox_keys set used_at = now() where hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') returning user_id into owner;
  if owner is null then return false; end if;
  -- A null type is only a test of the key.
  if p_type is null then return true; end if;
  delete from finely.inbox where user_id = owner and settled_at < now() - interval '7 days';
  insert into finely.inbox (id, user_id, transaction_type, amount, occurred_on, account, balance) values (p_id, owner, p_type, p_amount, p_on, p_account, p_balance) on conflict (id) do nothing;
  -- Somebody who never looks keeps the latest 300.
  delete from finely.inbox where id in (select id from finely.inbox where user_id = owner order by created_at desc, id offset 300);
  return true;
end;
$$;

-- 5. The shared answer of every page, now with the new columns and tables.
create or replace function finely.finely_start(p_starts date[], p_from date)
returns jsonb language sql stable set search_path = '' set statement_timeout = '6s' as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from (select currency_code, calendar_type, week_start_day, theme, dashboard, reserve from finely.user_settings where user_id = (select auth.uid())) s),
    'name', (select display_name from finely.profiles where id = (select auth.uid())),
    'summary', finely.finely_summary(p_starts),
    'accounts', (select coalesce(jsonb_agg(a), '[]') from (select id, name, account_type, color, opening_balance, archived_at from finely.accounts order by created_at, id) a),
    'categories', (select coalesce(jsonb_agg(c), '[]') from (select id, name, category_type, color, icon, sort_order, archived_at, parent_id from finely.categories order by sort_order, name, id) c),
    'budgets', (select coalesce(jsonb_agg(b), '[]') from (select id, category_id, monthly_limit, rollover, starts_on from finely.budgets order by created_at, id) b),
    'goals', (select coalesce(jsonb_agg(g), '[]') from (
      select g.id, g.name, g.target_amount, g.target_date, g.note, g.color, g.icon,
        (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'amount', x.amount, 'occurred_on', x.occurred_on)), '[]') from finely.goal_contributions x where x.goal_id = g.id) as goal_contributions
      from finely.goals g where g.archived_at is null order by g.created_at desc, g.id) g),
    'installments', (select coalesce(jsonb_agg(i), '[]') from (
      select i.id, i.name, i.creditor, i.monthly_amount, i.total_installments, i.start_on, i.color, i.note,
        (select coalesce(jsonb_agg(jsonb_build_object('installment_number', x.installment_number, 'paid_on', x.paid_on)), '[]') from finely.installment_payments x where x.installment_id = i.id) as installment_payments
      from finely.installments i order by i.start_on, i.id) i),
    'investments', (select coalesce(jsonb_agg(v), '[]') from (
      select v.id, v.asset_type, v.asset_code, v.asset_name,
        (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'transaction_type', x.transaction_type, 'quantity', x.quantity, 'amount_paid', x.amount_paid, 'occurred_on', x.occurred_on, 'note', x.note, 'created_at', x.created_at)), '[]') from finely.investment_transactions x where x.investment_id = v.id) as investment_transactions
      from finely.investments v order by v.created_at, v.id) v),
    'recurring', (select coalesce(jsonb_agg(r), '[]') from (select id, transaction_type, amount, account_id, to_account_id, category_id, note, tags, frequency, calendar_type, start_on, next_on, end_on, auto, paused from finely.recurring_transactions order by next_on, id) r),
    'people', (select coalesce(jsonb_agg(p), '[]') from (
      select p.id, p.name, p.note, p.color,
        (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'direction', x.direction, 'amount', x.amount, 'occurred_on', x.occurred_on, 'due_on', x.due_on, 'account_id', x.account_id, 'note', x.note, 'created_at', x.created_at)), '[]') from finely.person_entries x where x.person_id = p.id) as person_entries
      from finely.people p order by p.name, p.id) p),
    'cheques', (select coalesce(jsonb_agg(q), '[]') from (select id, direction, amount, due_on, party, bank, number, account_id, category_id, note, status, settled_on from finely.cheques where status <> 'cleared' or settled_on >= current_date - 400 order by due_on, id) q),
    'inbox', (select coalesce(jsonb_agg(n), '[]') from (select id, transaction_type, amount, occurred_on, account, balance from finely.inbox where settled_at is null order by created_at desc, id limit 50) n),
    'latest', (select coalesce(jsonb_agg(t), '[]') from (select id, transaction_type, amount, occurred_on, note, tags, account_id, to_account_id, category_id, recurring_id, split_id from finely.transactions where user_id = (select auth.uid()) order by occurred_on desc, created_at desc, id limit 7) t),
    'rows', (select case when count(*) > 3000 then null else coalesce(jsonb_agg(t), '[]') end from (select id, transaction_type, amount, occurred_on, note, tags, account_id, to_account_id, category_id, recurring_id, split_id from finely.transactions where user_id = (select auth.uid()) and occurred_on >= p_from order by occurred_on desc, created_at desc, id limit 3001) t)
  );
$$;

-- Asking for a category also finds what is filed under its subcategories.
create or replace function finely.finely_filtered_totals(p_type text default null, p_account uuid default null, p_category uuid default null, p_tag text default null, p_from date default null, p_to date default null,
  p_term text default null, p_term_categories uuid[] default '{}', p_term_accounts uuid[] default '{}', p_term_tags text[] default '{}')
returns table (income bigint, expense bigint)
language sql
stable
set search_path = '' set statement_timeout = '4s'
as $$
  select coalesce(sum(amount) filter (where transaction_type = 'income'), 0)::bigint, coalesce(sum(amount) filter (where transaction_type = 'expense'), 0)::bigint
  from finely.transactions
  where user_id = (select auth.uid())
    and (p_type is null or transaction_type = p_type)
    and (p_account is null or account_id = p_account or to_account_id = p_account)
    and (p_category is null or category_id = p_category or category_id in (select id from finely.categories where parent_id = p_category))
    and (p_tag is null or tags @> array[p_tag])
    and (p_from is null or occurred_on >= p_from)
    and (p_to is null or occurred_on <= p_to)
    and (p_term is null or note ilike p_term or category_id = any(p_term_categories) or account_id = any(p_term_accounts) or tags && p_term_tags);
$$;

revoke all on function finely.finely_check_parent() from public;
revoke all on function finely.finely_new_inbox_key() from public;
revoke all on function finely.finely_receive(text, uuid, text, bigint, date, text, bigint) from public;
grant execute on function finely.finely_new_inbox_key() to authenticated;
grant execute on function finely.finely_receive(text, uuid, text, bigint, date, text, bigint) to service_role;

notify pgrst, 'reload schema';
