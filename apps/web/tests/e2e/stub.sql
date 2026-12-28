-- The parts of a Supabase database that the migrations expect. Only for throwaway test databases.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login password 'x' noinherit; grant anon, authenticated, service_role to authenticator;
create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text unique, password text, meta jsonb default '{}');
create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, created_at timestamptz default now());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to authenticated, anon;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid,bucket_id text,name text); create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
alter role authenticated set statement_timeout = '8s';
