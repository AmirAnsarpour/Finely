-- Totals are added up here, so a browser no longer downloads every transaction to show a balance.
-- Both functions run with the caller's own rights: row level security still decides which rows they see.

-- p_starts holds the first day of each month in the user's calendar, oldest first. A date outside that range is returned as its own day.
create function finely.finely_summary(p_starts date[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  with mine as materialized (
    select t.transaction_type as kind, t.amount, t.account_id, t.to_account_id, t.category_id, t.tags,
      case when t.occurred_on >= p_starts[1] and t.occurred_on < p_starts[cardinality(p_starts)] then p_starts[width_bucket(t.occurred_on, p_starts)] else t.occurred_on end as month
    from finely.transactions t
    where t.user_id = (select auth.uid())
  ), moves as (
    select account_id, month, kind, amount, case kind when 'income' then amount else -amount end as delta from mine
    union all
    select to_account_id, month, 'moved-in', 0, amount from mine where kind = 'transfer'
    union all
    select e.account_id, case when e.occurred_on >= p_starts[1] and e.occurred_on < p_starts[cardinality(p_starts)] then p_starts[width_bucket(e.occurred_on, p_starts)] else e.occurred_on end,
      case e.direction when 'got' then 'moved-in' else 'person' end, 0, case e.direction when 'got' then e.amount else -e.amount end
    from finely.person_entries e
    where e.user_id = (select auth.uid()) and e.account_id is not null
  )
  select jsonb_build_object(
    'accounts', (select coalesce(jsonb_agg(a), '[]') from (
      select account_id as id, sum(delta) as delta, coalesce(sum(amount) filter (where kind = 'income'), 0) as income, coalesce(sum(amount) filter (where kind = 'expense'), 0) as expense,
        count(*) as count, count(*) filter (where kind in ('income', 'moved-in')) as inflows
      from moves group by account_id) a),
    'months', (select coalesce(jsonb_agg(m), '[]') from (
      select month as date, kind as transaction_type, category_id, sum(amount) as amount, count(*) as count from mine group by month, kind, category_id) m),
    'cash', (select coalesce(jsonb_agg(c), '[]') from (
      select m.month as date, sum(m.delta) as delta from moves m left join finely.accounts a on a.id = m.account_id where a.archived_at is null group by m.month) c),
    'tags', (select coalesce(jsonb_agg(g), '[]') from (
      select tag, count(*) as count, coalesce(sum(amount) filter (where kind = 'income'), 0) as income, coalesce(sum(amount) filter (where kind = 'expense'), 0) as expense
      from mine, unnest(tags) as tag group by tag order by count(*) desc, tag limit 500) g)
  );
$$;

-- The sums above the transaction list. The conditions mirror the filters the page puts on the table itself.
create function finely.finely_filtered_totals(p_type text default null, p_account uuid default null, p_category uuid default null, p_tag text default null, p_from date default null, p_to date default null,
  p_term text default null, p_term_categories uuid[] default '{}', p_term_accounts uuid[] default '{}', p_term_tags text[] default '{}')
returns table (income bigint, expense bigint)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(amount) filter (where transaction_type = 'income'), 0)::bigint, coalesce(sum(amount) filter (where transaction_type = 'expense'), 0)::bigint
  from finely.transactions
  where user_id = (select auth.uid())
    and (p_type is null or transaction_type = p_type)
    and (p_account is null or account_id = p_account or to_account_id = p_account)
    and (p_category is null or category_id = p_category)
    and (p_tag is null or tags @> array[p_tag])
    and (p_from is null or occurred_on >= p_from)
    and (p_to is null or occurred_on <= p_to)
    and (p_term is null or note ilike p_term or category_id = any(p_term_categories) or account_id = any(p_term_accounts) or tags && p_term_tags);
$$;

revoke all on function finely.finely_summary(date[]) from public;
revoke all on function finely.finely_filtered_totals(text, uuid, uuid, text, date, date, text, uuid[], uuid[], text[]) from public;
grant execute on function finely.finely_summary(date[]) to authenticated;
grant execute on function finely.finely_filtered_totals(text, uuid, uuid, text, date, date, text, uuid[], uuid[], text[]) to authenticated;

-- The list is read newest first, a page at a time.
create index transactions_user_order_idx on finely.transactions(user_id, occurred_on desc, created_at desc, id);
drop index finely.transactions_user_date_idx;

notify pgrst, 'reload schema';
