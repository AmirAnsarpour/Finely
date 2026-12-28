#!/bin/sh
# Prepares the database for Finely. "roles" runs before the login service, "schema" after it. Both can run again and again.
set -eu
export PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGUSER="$DB_ADMIN_USER" PGPASSWORD="$DB_ADMIN_PASSWORD" PGDATABASE="$DB_NAME" PGCONNECT_TIMEOUT=10 PGOPTIONS="-c client_min_messages=warning"
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

if [ "$1" = roles ]; then
  if ! sql -c "select 1" >/dev/null 2>&1; then
    # Either the database is not there yet, or the server cannot be reached. The next line says which.
    [ "$(sql -d postgres -Atc "select count(*) from pg_database where datname = '$DB_NAME'")" = 0 ] && createdb "$DB_NAME" && echo "Made the database $DB_NAME."
  fi
  sql -1 -v auth_password="$DB_AUTH_PASSWORD" -v rest_password="$DB_REST_PASSWORD" <<'SQL'
do $$
declare name text;
begin
  if current_setting('server_version_num')::int < 150000 then raise exception 'Finely needs Postgres 15 or newer.'; end if;
  if not (select rolsuper from pg_roles where rolname = current_user) then raise exception 'DB_ADMIN_USER has to be a superuser. Only the two setup steps use it.'; end if;
  if exists (select 1 from pg_namespace n join pg_roles r on r.oid = n.nspowner where n.nspname = 'auth' and r.rolname <> 'finely_auth') then
    raise exception 'This database already has a schema named "auth" that belongs to something else. Use another DB_NAME.';
  end if;
  -- "postgres" is named by the login service, also where the superuser is called something else.
  foreach name in array array['anon', 'authenticated', 'service_role', 'finely_owner', 'finely_auth', 'finely_rest', 'postgres'] loop
    if not exists (select 1 from pg_roles where rolname = name) then execute format('create role %I nologin noinherit', name); end if;
  end loop;
end;
$$;
-- service_role is the site's own server, finely_owner owns the tables and the functions. Nobody can log in as either.
alter role service_role bypassrls; alter role finely_owner bypassrls;
alter role finely_auth login password :'auth_password'; alter role finely_rest login password :'rest_password';
grant anon, authenticated, service_role to finely_rest;
alter role anon set statement_timeout = '3s'; alter role authenticated set statement_timeout = '8s';
alter role finely_auth set search_path = 'auth';
create schema if not exists auth authorization finely_auth;
grant usage on schema auth to anon, authenticated, service_role, finely_owner;
select format('grant connect, create on database %I to finely_owner', current_database()) \gexec
select format('grant connect on database %I to finely_auth, finely_rest', current_database()) \gexec
SQL
  echo "Roles are ready."
else
  sql -1 <<'SQL'
grant select, delete, references on auth.users to finely_owner;
grant select, insert, update, delete on auth.sessions to finely_owner;
create table if not exists auth.finely_migrations (name text primary key, at timestamptz not null default now());
SQL
  for file in /migrations/*.sql; do
    name=$(basename "$file")
    # This one only sets up Supabase's own API server.
    case "$name" in *_expose_data_api.sql) continue ;; esac
    [ "$(sql -Atc "select count(*) from auth.finely_migrations where name = '$name'")" = 0 ] || continue
    { echo "set role finely_owner;"; cat "$file"; echo; echo "reset role; insert into auth.finely_migrations(name) values ('$name');"; } | sql -1 && echo "Applied $name"
  done
  sql -c "notify pgrst, 'reload schema'"
  echo "The schema is up to date."
fi
