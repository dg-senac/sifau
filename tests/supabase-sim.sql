-- ============================================================================
-- SIFAU — Ambiente Supabase simulado para testes locais de SQL
-- ============================================================================
-- Este arquivo NÃO é executado no Supabase. Ele existe apenas para permitir
-- rodar o schema do SIFAU em um PostgreSQL comum (via PGlite), reproduzindo o
-- mínimo que o Supabase fornece de fábrica:
--
--   * schema `auth` com `auth.users`, `auth.uid()`, `auth.role()` e `auth.jwt()`
--   * schema `storage` com `buckets`, `objects`, as 4 operações de RLS e
--     `storage.foldername()` — o schema do SIFAU depende disso desde os anexos:
--     há gatilhos anti-base64, políticas por pasta do usuário e o bucket
--     `sifau-anexos`. Sem o stub, metade das suítes não roda
--   * as roles `anon`, `authenticated`, `service_role` e `supabase_auth_admin`
--
-- Sem isso, o schema do SIFAU não pode ser aplicado fora do Supabase, porque
-- ele referencia `auth.users` e `auth.uid()` em chaves estrangeiras, triggers
-- e políticas de RLS.
--
-- As colunas de `auth.users` abaixo são o subconjunto realmente usado pelo
-- SIFAU (id, email, raw_user_meta_data, banned_until, email_confirmed_at).
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS extensions;

-- O Supabase instala `pgcrypto` em `extensions`, e o schema do SIFAU chama
-- `extensions.crypt()` / `extensions.gen_salt()` / `extensions.gen_random_uuid()`.
-- O PGlite não traz a extensão: estas versões mínimas existem só para o
-- harness conseguir aplicar o SQL real. `crypt` aqui é um marcador (prefixo +
-- hash), nunca um hash de verdade — o teste verifica que a senha NÃO fica em
-- texto claro, não a força do bcrypt, que é do Postgres de produção.
CREATE OR REPLACE FUNCTION extensions.gen_random_uuid() RETURNS uuid
LANGUAGE sql VOLATILE AS $$ SELECT gen_random_uuid() $$;

CREATE OR REPLACE FUNCTION extensions.gen_salt(text) RETURNS text
LANGUAGE sql VOLATILE AS $$ SELECT '$2a$sim$' || substr(md5(random()::text), 1, 16) $$;

CREATE OR REPLACE FUNCTION extensions.crypt(text, text) RETURNS text
LANGUAGE sql VOLATILE AS $$ SELECT $2 || ':' || md5($1 || $2) $$;

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE supabase_auth_admin NOLOGIN;

-- Réplica mínima de `auth.users` do Supabase, com as colunas que o schema do
-- SIFAU realmente toca. `admin_create_fiscal()` grava a conta inteira aqui
-- (inclusive `instance_id` e os tokens vazios exigidos pelo GoTrue), por isso
-- elas existem também no simulador: o teste vale só se rodar o SQL real.
CREATE TABLE IF NOT EXISTS auth.users (
  instance_id uuid,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  encrypted_password text,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  aud text DEFAULT 'authenticated',
  role text DEFAULT 'authenticated',
  confirmation_token text DEFAULT '',
  recovery_token text DEFAULT '',
  email_change_token_new text DEFAULT '',
  email_change text DEFAULT ''
);

-- `id` sem default de propósito: é assim no Supabase, e o RPC precisa
-- preenchê-lo. Foi um INSERT sem essa coluna que passou despercebido enquanto
-- o simulador gerava o valor sozinho.
CREATE TABLE IF NOT EXISTS auth.identities (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id text NOT NULL,
  provider text NOT NULL,
  identity_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_sign_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Equivalente ao `auth.uid()` do Supabase: lê o `sub` do JWT da requisição.
-- Nos testes, definimos esse valor com SET request.jwt.claim.sub = '<uuid>'.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'anon')
$$;

CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

-- O Supabase concede acesso aos schemas por padrão para essas roles.
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Tabelas do Storage
-- ----------------------------------------------------------------------------
-- No Supabase elas existem antes de qualquer migration e são gerenciadas pelo
-- serviço de Storage. Aqui a gente reproduz o suficiente para poder TESTAR as
-- políticas de bucket: sem isso, a única forma de validar o acesso aos
-- arquivos seria em produção, com foto real de fiscal.
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text REFERENCES storage.buckets(id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Mesma função do Supabase: as pastas do caminho, sem o nome do arquivo.
-- `storage.foldername('a/b/foto.jpg')` → `{a,b}`.
CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

GRANT SELECT ON storage.buckets TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
