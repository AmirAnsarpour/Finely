grant delete on finely.user_sessions to authenticated;

create policy "finely_user_sessions_delete_own"
on finely.user_sessions
for delete
to authenticated
using ((select auth.uid()) = user_id);
