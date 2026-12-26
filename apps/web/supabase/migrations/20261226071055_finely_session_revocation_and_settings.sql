-- 1. Settings: amounts are stored in rial, so only units with a fixed ratio to it are valid.
update finely.user_settings set currency_code = 'IRT' where currency_code not in ('IRT', 'IRR');
alter table finely.user_settings
  add constraint user_settings_currency_code_supported check (currency_code in ('IRT', 'IRR')),
  alter column theme set default 'system';

-- 2. Remember which login session each device row belongs to. The value always comes from the verified token.
alter table finely.user_sessions add column session_id uuid;

create function finely.finely_stamp_session_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid;
  return new;
end;
$$;

create trigger user_sessions_stamp_session_id
before insert or update on finely.user_sessions
for each row execute function finely.finely_stamp_session_id();

-- 3. Revoking a device ends its login session, which also invalidates its refresh token.
create function finely.finely_end_revoked_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.sessions s
  using finely.user_sessions d
  where d.user_id = new.user_id
    and d.device_id::text = new.device_id
    and s.id = d.session_id
    and s.user_id = new.user_id;
  return new;
end;
$$;
revoke all on function finely.finely_end_revoked_session() from public;

create trigger revoked_device_sessions_end_session
after insert on finely.revoked_device_sessions
for each row execute function finely.finely_end_revoked_session();

-- 4. An access token outlives its session by up to an hour. Refuse financial data to tokens whose session is gone.
create function finely.finely_session_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions
    where id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and user_id = auth.uid()
  );
$$;
revoke all on function finely.finely_session_active() from public;
grant execute on function finely.finely_session_active() to authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'user_settings', 'accounts', 'categories', 'transactions', 'budgets',
    'goals', 'goal_contributions', 'installments', 'installment_payments',
    'investments', 'investment_transactions', 'user_sessions'
  ] loop
    execute format('create policy %I on finely.%I as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()))', 'finely_active_session_' || table_name, table_name);
  end loop;
end;
$$;
