create table finely.revoked_device_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  revoked_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

alter table finely.revoked_device_sessions enable row level security;

create policy "finely_revoked_device_sessions_select_own" on finely.revoked_device_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "finely_revoked_device_sessions_insert_own" on finely.revoked_device_sessions for insert to authenticated with check ((select auth.uid()) = user_id);
grant select, insert on finely.revoked_device_sessions to authenticated;
