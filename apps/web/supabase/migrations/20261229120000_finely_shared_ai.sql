-- One AI connection for the whole site, set by the admin; money kept aside until a day; and the fourth button of the phone's bar.

-- 1. What a person chooses. A reserve with a day counts until that day, one without counts always.
alter table finely.user_settings
  add column reserve_until date,
  add column quick_tab text check (quick_tab ~ '^[a-z]{1,20}$'),
  add column ai boolean not null default true;

-- 2. The connection. Only the site's own server can read it, and the key in it is encrypted with a secret that is not in this database.
create table finely.ai_settings (
  id boolean primary key default true check (id),
  provider text not null check (provider in ('anthropic', 'openai', 'google', 'custom')),
  model text not null check (char_length(model) between 1 and 200),
  base_url text not null default '' check (char_length(base_url) <= 300),
  secret text not null default '',
  language text not null default 'fa' check (language in ('fa', 'en', 'auto')),
  auto_monthly boolean not null default false,
  per_person integer not null default 30 check (per_person between 0 and 10000),
  everyone integer not null default 500 check (everyone between 0 and 1000000),
  updated_at timestamptz not null default now()
);
-- How often it was used and for what. Never what was asked or answered.
create table finely.ai_usage (
  day date not null default current_date,
  user_id uuid not null references auth.users(id) on delete cascade,
  task text not null check (task ~ '^[a-z-]{1,20}$'),
  count integer not null default 0, input bigint not null default 0, output bigint not null default 0,
  primary key (day, user_id, task)
);
create index ai_usage_user_id_idx on finely.ai_usage(user_id);
alter table finely.ai_settings enable row level security;
alter table finely.ai_usage enable row level security;
revoke all on finely.ai_settings, finely.ai_usage from anon, authenticated;
grant select, insert, update, delete on finely.ai_settings to service_role;

create function finely.finely_ai_log(p_user uuid, p_task text, p_input bigint, p_output bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if random() < 0.01 then delete from finely.ai_usage where day < current_date - 90; end if;
  insert into finely.ai_usage as u (user_id, task, count, input, output) values (p_user, p_task, 1, greatest(0, p_input), greatest(0, p_output))
  on conflict (day, user_id, task) do update set count = u.count + 1, input = u.input + excluded.input, output = u.output + excluded.output;
end;
$$;
create function finely.finely_ai_report()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t order by t.count desc), '[]') from (
    select task, sum(count)::bigint as count, count(distinct user_id)::integer as people, sum(input)::bigint as input, sum(output)::bigint as output
    from finely.ai_usage where day > current_date - 30 group by task) t;
$$;
revoke all on function finely.finely_ai_log(uuid, text, bigint, bigint) from public;
revoke all on function finely.finely_ai_report() from public;
grant execute on function finely.finely_ai_log(uuid, text, bigint, bigint) to service_role;
grant execute on function finely.finely_ai_report() to service_role;

-- 3. The shared answer of every page, now with the new settings.
create or replace function finely.finely_start(p_starts date[], p_from date)
returns jsonb language sql stable set search_path = '' set statement_timeout = '6s' as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from (select currency_code, calendar_type, week_start_day, theme, dashboard, reserve, reserve_until, quick_tab, ai from finely.user_settings where user_id = (select auth.uid())) s),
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

notify pgrst, 'reload schema';
