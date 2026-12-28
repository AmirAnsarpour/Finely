-- 1. Which cards the overview shows, and in what order. Null means the standard layout.
alter table finely.user_settings add column dashboard jsonb check (dashboard is null or (jsonb_typeof(dashboard) = 'object' and pg_column_size(dashboard) < 4096));

-- 2. Browsers that asked to be reminded. The server posts to `endpoint`, so only the push services of real browsers are accepted.
create table finely.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  days smallint not null default 3 check (days between 0 and 30),
  -- The last day something was sent. Claimed before sending, so two runs on one day send once.
  sent_on date,
  created_at timestamptz not null default timezone('utc', now())
);
create index push_subscriptions_user_id_idx on finely.push_subscriptions(user_id);
alter table finely.push_subscriptions enable row level security;
grant select, delete on finely.push_subscriptions to authenticated;
create policy finely_select_own_push on finely.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy finely_delete_own_push on finely.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
create policy finely_active_session_push on finely.push_subscriptions as restrictive for all to authenticated using ((select finely.finely_session_active()));

-- One browser has one endpoint. If someone else signs in there, it moves to them.
create function finely.finely_save_push(p_endpoint text, p_p256dh text, p_auth text, p_days smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not finely.finely_session_active() then raise exception 'finely: no session' using errcode = '42501'; end if;
  insert into finely.push_subscriptions(user_id, endpoint, p256dh, auth, days) values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_days)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, days = excluded.days,
    sent_on = case when finely.push_subscriptions.user_id = excluded.user_id then finely.push_subscriptions.sent_on end;
  delete from finely.push_subscriptions where user_id = auth.uid() and id not in (select id from finely.push_subscriptions where user_id = auth.uid() order by created_at desc limit 10);
end;
$$;
revoke all on function finely.finely_save_push(text, text, text, smallint) from public;
grant execute on function finely.finely_save_push(text, text, text, smallint) to authenticated;

-- 3. What the daily sender may read. It runs on the server with the secret key and never writes to anything but its own table.
grant select, update, delete on finely.push_subscriptions to service_role;
grant select on finely.installments, finely.installment_payments, finely.recurring_transactions, finely.people, finely.person_entries, finely.user_settings to service_role;

notify pgrst, 'reload schema';
