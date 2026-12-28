-- Only where Supabase Storage exists. Pictures now live in finely.avatars (20261227120000), so a plain Postgres needs none of this.
do $guard$
begin
if to_regclass('storage.buckets') is null then return; end if;
-- Private bucket dedicated to Finely. Each user can only access their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('finely-avatars', 'finely-avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "finely_avatar_select_own" on storage.objects for select to authenticated
using (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));

create policy "finely_avatar_insert_own" on storage.objects for insert to authenticated
with check (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));

create policy "finely_avatar_update_own" on storage.objects for update to authenticated
using (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text))
with check (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));

create policy "finely_avatar_delete_own" on storage.objects for delete to authenticated
using (bucket_id = 'finely-avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
end;
$guard$;
