create table finely.user_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  device_label text not null check (char_length(device_label) between 1 and 120),
  last_seen_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, device_id)
);

alter table finely.user_sessions enable row level security;

create policy "finely_user_sessions_select_own" on finely.user_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "finely_user_sessions_insert_own" on finely.user_sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "finely_user_sessions_update_own" on finely.user_sessions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on finely.user_sessions to authenticated;
