-- For many users at once: one request per page, limits per user, a time limit on heavy reads, and a way to see what is going on.
-- A statement_timeout on a function is applied by the API before it calls the function (db-hoisted-tx-settings).

-- 1. Money the user does not want to count on. Zero means everything may be spent.
alter table finely.user_settings add column reserve bigint not null default 0 check (reserve >= 0);

-- 2. Everything a page needs, in one request. It runs with the caller's own rights, so row level security still decides.
-- `rows` is null when there are more than 3,000: the page then asks for them on its own.
create function finely.finely_start(p_starts date[], p_from date)
returns jsonb language sql stable set search_path = '' set statement_timeout = '6s' as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from (select currency_code, calendar_type, week_start_day, theme, dashboard, reserve from finely.user_settings where user_id = (select auth.uid())) s),
    'name', (select display_name from finely.profiles where id = (select auth.uid())),
    'summary', finely.finely_summary(p_starts),
    'accounts', (select coalesce(jsonb_agg(a), '[]') from (select id, name, account_type, color, opening_balance, archived_at from finely.accounts order by created_at, id) a),
    'categories', (select coalesce(jsonb_agg(c), '[]') from (select id, name, category_type, color, icon, sort_order, archived_at from finely.categories order by sort_order, name, id) c),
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
    'latest', (select coalesce(jsonb_agg(t), '[]') from (select id, transaction_type, amount, occurred_on, note, tags, account_id, to_account_id, category_id, recurring_id from finely.transactions where user_id = (select auth.uid()) order by occurred_on desc, created_at desc, id limit 7) t),
    'rows', (select case when count(*) > 3000 then null else coalesce(jsonb_agg(t), '[]') end from (select id, transaction_type, amount, occurred_on, note, tags, account_id, to_account_id, category_id, recurring_id from finely.transactions where user_id = (select auth.uid()) and occurred_on >= p_from order by occurred_on desc, created_at desc, id limit 3001) t)
  );
$$;

-- 3. "This device is still here", in one request instead of three. False means the device was signed out from elsewhere.
create function finely.finely_heartbeat(p_device uuid, p_label text)
returns boolean language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or not finely.finely_session_active() or exists (select 1 from finely.revoked_device_sessions where user_id = auth.uid() and device_id = p_device::text) then return false; end if;
  insert into finely.user_sessions as s (user_id, device_id, device_label, last_seen_at) values (auth.uid(), p_device, p_label, now())
  on conflict (user_id, device_id) do update set device_label = excluded.device_label, last_seen_at = excluded.last_seen_at;
  return true;
end;
$$;

alter function finely.finely_summary(date[]) set statement_timeout = '6s';
alter function finely.finely_filtered_totals(text, uuid, uuid, text, date, date, text, uuid[], uuid[], text[]) set statement_timeout = '4s';
alter function finely.finely_spaces(date, date) set statement_timeout = '4s';

-- 4. Limits per user: how much one person can store, and how often they can write. Far above ordinary use.
create table finely.write_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minute timestamptz not null,
  writes integer not null
);
alter table finely.write_usage enable row level security;

create function finely.finely_count_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare mine integer;
begin
  -- Not for server jobs, nor for rows that go because their parent went.
  if auth.uid() is null or pg_trigger_depth() > 1 then return null; end if;
  insert into finely.write_usage as u (user_id, minute, writes) values (auth.uid(), date_trunc('minute', now()), 1)
  on conflict (user_id) do update set writes = case when u.minute = excluded.minute then u.writes + 1 else 1 end, minute = excluded.minute
  returning writes into mine;
  -- An upsert counts twice, and restoring a full backup is about 250 of them.
  if mine > 600 then raise exception 'finely: too many writes' using errcode = 'FN005'; end if;
  return null;
end;
$$;

create function finely.finely_limit_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
declare total integer; most integer = tg_argv[0]::integer; owner_column text = coalesce(tg_argv[1], 'user_id'); owner uuid;
begin
  if auth.uid() is null then return null; end if;
  for owner in execute format('select distinct %I from fresh', owner_column) loop
    execute format('select count(*) from (select 1 from finely.%I where %I = $1 limit $2) x', tg_table_name, owner_column) into total using owner, most + 1;
    if total > most then raise exception 'finely: too many rows in %', tg_table_name using errcode = 'FN004'; end if;
  end loop;
  return null;
end;
$$;

do $$
declare entry record;
begin
  for entry in select * from (values
    ('accounts', 200, 'user_id'), ('categories', 500, 'user_id'), ('transactions', 60000, 'user_id'), ('budgets', 500, 'user_id'), ('goals', 300, 'user_id'), ('goal_contributions', 10000, 'user_id'),
    ('installments', 300, 'user_id'), ('installment_payments', 20000, 'user_id'), ('investments', 300, 'user_id'), ('investment_transactions', 10000, 'user_id'), ('recurring_transactions', 300, 'user_id'),
    ('people', 1000, 'user_id'), ('person_entries', 10000, 'user_id'), ('user_sessions', 200, 'user_id'), ('revoked_device_sessions', 2000, 'user_id'), ('space_expenses', 20000, 'space_id')
  ) as t(name, most, owner_column) loop
    execute format('create trigger %I after insert on finely.%I referencing new table as fresh for each statement execute function finely.finely_limit_rows(%L, %L)', entry.name || '_limit_rows', entry.name, entry.most, entry.owner_column);
    execute format('create trigger %I before insert or update or delete on finely.%I for each statement execute function finely.finely_count_write()', entry.name || '_count_write', entry.name);
  end loop;
end;
$$;
create trigger profiles_count_write before insert or update or delete on finely.profiles for each statement execute function finely.finely_count_write();
create trigger user_settings_count_write before insert or update or delete on finely.user_settings for each statement execute function finely.finely_count_write();

-- Fields that had no length. Not checked against rows that already exist, only from now on.
alter table finely.transactions add constraint transactions_tags_size check (cardinality(tags) <= 50 and pg_column_size(tags) <= 8000) not valid;
alter table finely.recurring_transactions add constraint recurring_transactions_tags_size check (cardinality(tags) <= 50 and pg_column_size(tags) <= 8000) not valid;
alter table finely.installments add constraint installments_size check (total_installments <= 600 and char_length(creditor) <= 200) not valid;
alter table finely.categories add constraint categories_icon_size check (char_length(icon) <= 60) not valid;
alter table finely.goals add constraint goals_icon_size check (char_length(icon) <= 60) not valid;
alter table finely.profiles add constraint profiles_name_size check (char_length(display_name) <= 80) not valid;
alter table finely.revoked_device_sessions add constraint revoked_device_sessions_size check (char_length(device_id) <= 80) not valid;

-- Pictures: the site keeps one and deletes the old one, so ten is already too many. Only where Supabase Storage exists.
do $guard$
begin
if to_regclass('storage.objects') is null then return; end if;
create function finely.finely_avatar_count()
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from storage.objects where bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = auth.uid()::text;
$$;
drop policy "finely_avatar_insert_own" on storage.objects;
create policy "finely_avatar_insert_own" on storage.objects for insert to authenticated
with check (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text) and (select finely.finely_avatar_count()) < 10);
revoke all on function finely.finely_avatar_count() from public;
grant execute on function finely.finely_avatar_count() to authenticated;
end;
$guard$;

-- 5. What only the server may touch: counters for sign-up attempts, errors, speed and the last known prices.
create table finely.rate_limits (key text primary key check (char_length(key) <= 100), until timestamptz not null, count integer not null);
create table finely.error_log (
  fingerprint text primary key check (char_length(fingerprint) <= 64),
  source text not null check (source in ('browser', 'server')),
  code text not null check (char_length(code) <= 40),
  message text not null check (char_length(message) <= 300),
  path text not null check (char_length(path) <= 120),
  count bigint not null default 1,
  hour timestamptz not null default date_trunc('hour', now()),
  hour_count integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  alerted_at timestamptz
);
create index error_log_last_at_idx on finely.error_log(last_at desc);
-- How long people waited, counted per hour. Eight rows an hour, so many visitors do not queue for one.
create table finely.speed_log (
  hour timestamptz not null, shard smallint not null, count integer not null default 0,
  under_500 integer not null default 0, under_1000 integer not null default 0, under_3000 integer not null default 0, busy integer not null default 0,
  primary key (hour, shard)
);
create table finely.last_prices (id boolean primary key default true check (id), prices jsonb not null, at timestamptz not null default now());
alter table finely.rate_limits enable row level security;
alter table finely.error_log enable row level security;
alter table finely.speed_log enable row level security;
alter table finely.last_prices enable row level security;
grant select, insert, update on finely.last_prices to service_role;

-- True while this key has tries left in the current window.
create function finely.finely_take(p_key text, p_limit integer, p_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  if random() < 0.01 then delete from finely.rate_limits where until < now(); end if;
  insert into finely.rate_limits as r (key, until, count) values (p_key, now() + make_interval(secs => p_seconds), 1)
  on conflict (key) do update set count = case when r.until < now() then 1 else r.count + 1 end, until = case when r.until < now() then excluded.until else r.until end
  returning count into used;
  return used <= p_limit;
end;
$$;

-- Adds one to an error and says whether somebody should be told: at once for a new one, after 20 in an hour when it can be one person's bad connection.
-- The same error alerts at most every three hours, and all of them together at most ten times an hour.
create function finely.finely_log_error(p_fingerprint text, p_source text, p_code text, p_message text, p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare entry finely.error_log; print text = p_fingerprint;
begin
  if random() < 0.01 then delete from finely.error_log where last_at < now() - interval '30 days'; end if;
  -- Nobody can fill the table with invented errors.
  if not exists (select 1 from finely.error_log where fingerprint = print) and (select count(*) from finely.error_log) >= 500 then print = 'other'; end if;
  insert into finely.error_log as e (fingerprint, source, code, message, path) values (print, p_source, left(p_code, 40), left(p_message, 300), left(p_path, 120))
  on conflict (fingerprint) do update set count = e.count + 1, last_at = now(), path = excluded.path, hour = date_trunc('hour', now()), hour_count = case when e.hour = date_trunc('hour', now()) then e.hour_count + 1 else 1 end
  returning * into entry;
  if entry.alerted_at > now() - interval '3 hours' or (entry.code = 'NETWORK' and entry.hour_count < 20) or (select count(*) from finely.error_log where alerted_at > now() - interval '1 hour') >= 10 then return false; end if;
  update finely.error_log set alerted_at = now() where fingerprint = print and alerted_at is not distinct from entry.alerted_at;
  return found;
end;
$$;

create function finely.finely_log_speed(p_ms integer, p_busy boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if random() < 0.001 then delete from finely.speed_log where hour < now() - interval '30 days'; end if;
  insert into finely.speed_log as s (hour, shard, count, under_500, under_1000, under_3000, busy)
  values (date_trunc('hour', now()), floor(random() * 8), 1, (not p_busy and p_ms < 500)::int, (not p_busy and p_ms < 1000)::int, (not p_busy and p_ms < 3000)::int, p_busy::int)
  on conflict (hour, shard) do update set count = s.count + 1, under_500 = s.under_500 + excluded.under_500, under_1000 = s.under_1000 + excluded.under_1000, under_3000 = s.under_3000 + excluded.under_3000, busy = s.busy + excluded.busy;
end;
$$;

-- Numbers about the whole service, never about one person.
create function finely.finely_health()
returns jsonb language sql stable security definer set search_path = '' set statement_timeout = '8s' as $$
  select jsonb_build_object(
    'connections', (select jsonb_build_object('used', count(*), 'active', count(*) filter (where state = 'active'), 'most', current_setting('max_connections')::int) from pg_catalog.pg_stat_activity where backend_type = 'client backend'),
    'size', pg_catalog.pg_database_size(current_database()),
    'tables', (select coalesce(jsonb_agg(t), '[]') from (select c.relname as name, pg_catalog.pg_total_relation_size(c.oid) as size, greatest(0, c.reltuples)::bigint as rows from pg_catalog.pg_class c where c.relnamespace = 'finely'::regnamespace and c.relkind = 'r' order by 2 desc limit 5) t),
    'users', (select jsonb_build_object('all', count(*), 'new', count(*) filter (where created_at > now() - interval '7 days')) from finely.profiles),
    'active', (select jsonb_build_object('day', count(distinct user_id) filter (where last_seen_at > now() - interval '1 day'), 'week', count(distinct user_id)) from finely.user_sessions where last_seen_at > now() - interval '7 days'),
    -- Of those who joined one to four weeks ago: who was here again during the last week?
    'returned', (select jsonb_build_object('of', count(*), 'back', count(*) filter (where exists (select 1 from finely.user_sessions s where s.user_id = p.id and s.last_seen_at > greatest(now() - interval '7 days', p.created_at + interval '7 days')))) from finely.profiles p where p.created_at between now() - interval '28 days' and now() - interval '7 days'),
    'speed', (select coalesce(jsonb_agg(h order by h.hour), '[]') from (select hour, sum(count) as count, sum(under_500) as under_500, sum(under_1000) as under_1000, sum(under_3000) as under_3000, sum(busy) as busy from finely.speed_log where hour > now() - interval '24 hours' group by hour) h),
    'errors', (select coalesce(jsonb_agg(e), '[]') from (select source, code, message, path, count, hour_count * (hour = date_trunc('hour', now()))::int as this_hour, first_at, last_at from finely.error_log where last_at > now() - interval '7 days' order by last_at desc limit 30) e),
    'push', (select jsonb_build_object('devices', count(*), 'last', max(sent_on)) from finely.push_subscriptions),
    'prices_at', (select at from finely.last_prices)
  );
$$;

-- 6. Deleting an account. Asks for a login of the last ten minutes, so an open tab on somebody else's computer is not enough.
-- The login itself is shared with other apps of this project. It only goes when no table of theirs points to it. True means it is gone.
create function finely.finely_delete_account()
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid = auth.uid(); entry record; used boolean = false;
begin
  if me is null or not finely.finely_session_active() then raise exception 'finely: no session' using errcode = '42501'; end if;
  if not exists (select 1 from auth.sessions where id = (auth.jwt() ->> 'session_id')::uuid and created_at > now() - interval '10 minutes') then raise exception 'finely: sign in again' using errcode = 'FN006'; end if;
  -- Shared spaces first: the triggers hand each one over, or close it. What others share with this person keeps the name, so their sums stay readable.
  update finely.space_members set left_at = coalesce(left_at, now()), user_id = null where user_id = me;
  for entry in select c.relname as name, a.attname as owner_column from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and c.relnamespace = 'finely'::regnamespace order by c.relname = 'write_usage' loop
    execute format('delete from finely.%I where %I = $1', entry.name, entry.owner_column) using me;
  end loop;
  for entry in select k.conrelid::regclass::text as name, a.attname as owner_column from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and n.nspname not in ('finely', 'auth', 'storage') loop
    begin
      if not used then execute format('select exists (select 1 from %s where %I = $1)', entry.name, entry.owner_column) into used using me; end if;
    exception when others then used = true; -- not allowed to look, so nothing is assumed
    end;
  end loop;
  if used then return false; end if;
  delete from auth.users where id = me;
  return true;
end;
$$;

do $$
declare signature text;
begin
  foreach signature in array array['finely_start(date[], date)', 'finely_heartbeat(uuid, text)', 'finely_delete_account()'] loop
    execute format('revoke all on function finely.%s from public', signature); execute format('grant execute on function finely.%s to authenticated', signature);
  end loop;
  foreach signature in array array['finely_take(text, integer, integer)', 'finely_log_error(text, text, text, text, text)', 'finely_log_speed(integer, boolean)', 'finely_health()'] loop
    execute format('revoke all on function finely.%s from public', signature); execute format('grant execute on function finely.%s to service_role', signature);
  end loop;
end;
$$;
revoke all on function finely.finely_count_write() from public;
revoke all on function finely.finely_limit_rows() from public;

notify pgrst, 'reload schema';
