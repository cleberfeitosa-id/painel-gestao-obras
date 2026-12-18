-- Somente no PGlite descartavel. Simula as dependencias das migracoes, nao o servico Supabase.
create role anon;
create role authenticated;
create role service_role;
create role supabase_admin;
create schema auth;
create schema storage;
create schema extensions;
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb,
  email_confirmed_at timestamptz, confirmed_at timestamptz);
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid, bucket_id text, owner uuid, owner_id text);

-- Reproduz os defaults para que REVOKE e GRANT do historico tenham o mesmo efeito no ensaio.
alter default privileges for role postgres, supabase_admin in schema public
  grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres, supabase_admin in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;
alter default privileges for role postgres, supabase_admin in schema public
  grant all on functions to postgres, anon, authenticated, service_role;
