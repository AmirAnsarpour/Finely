-- Profile pictures in a table of their own instead of a file store: one small JPEG each, so the app needs nothing but Postgres.
create table finely.avatars (
  user_id uuid primary key references auth.users(id) on delete cascade,
  picture text not null check (picture ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' and char_length(picture) <= 200000),
  updated_at timestamptz not null default now()
);
alter table finely.avatars enable row level security;
grant select, insert, update, delete on finely.avatars to authenticated;
create policy finely_own_avatars on finely.avatars for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy finely_active_session_avatars on finely.avatars as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()));
create trigger avatars_count_write before insert or update or delete on finely.avatars for each statement execute function finely.finely_count_write();

notify pgrst, 'reload schema';
