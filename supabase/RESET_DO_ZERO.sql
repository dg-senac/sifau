-- ============================================================================
-- SIFAU — reset do banco, do zero de verdade
-- ----------------------------------------------------------------------------
-- Deixa o banco como recém-instalado: **nenhuma** tabela, política, função,
-- bucket ou conta do SIFAU sobrevive. Depois deste script existe exatamente
-- uma coisa a fazer: rodar `supabase/SETUP_COMPLETO.sql` e recriar a conta do
-- administrador (ver `ADMIN_ACESSO.md`).
--
-- Por que apagar tudo em vez de "apagar só as contas": as tabelas de dados não
-- têm chave estrangeira para `auth.users`. Apagar usuários sem apagar as
-- tabelas deixaria ocorrências, vistorias, autos e logs **órfãos** — invisíveis
-- até para o administrador, ocupando espaço e podendo reaparecer em relatórios.
-- Recriar o schema é a única forma de garantir que "do zero" seja do zero.
--
-- COMO USAR (SQL Editor do Supabase, como `postgres`):
--   1. rode este arquivo inteiro;
--   2. rode `supabase/SETUP_COMPLETO.sql` inteiro;
--   3. crie a conta do administrador no painel Authentication > Users
--      (Add user > Create new user, com "Auto Confirm User");
--   4. rode `SELECT public.bootstrap_admin('seu@email.gov.br', 'Seu Nome');`
--
-- ⚠️  TUDO É APAGADO: ocorrências, fotos, vistorias, autos, documentos,
--     mensagens, logs e TODAS as contas (inclusive a do administrador atual).
--     Não há desfazer. Faça backup antes se existir algo que valha guardar.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Objetos do schema `public` — em ordem que ignora dependências.
--    `DROP ... CASCADE` cobre tabelas, views, funções, tipos, gatilhos e
--    políticas de uma vez; não é preciso enumerar 21 tabelas e 42 funções.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  objeto record;
BEGIN
  -- Views e materializadas primeiro: dependem das tabelas.
  FOR objeto IN
    SELECT schemaname, viewname AS nome, 'view' AS tipo
      FROM pg_views WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', objeto.schemaname, objeto.nome);
  END LOOP;

  FOR objeto IN
    SELECT schemaname, matviewname AS nome
      FROM pg_matviews WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS %I.%I CASCADE', objeto.schemaname, objeto.nome);
  END LOOP;

  -- Tabelas.
  FOR objeto IN
    SELECT schemaname, tablename AS nome
      FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS %I.%I CASCADE', objeto.schemaname, objeto.nome);
  END LOOP;

  -- Tipos e enums criados pelo SIFAU (não os internos do Postgres).
  FOR objeto IN
    SELECT n.nspname AS schemaname, t.typname AS nome
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public'
       AND t.typtype IN ('e', 'c', 'd')
       AND NOT EXISTS (
         SELECT 1 FROM pg_class c
          WHERE c.reltype = t.oid AND c.relkind IN ('r', 'v', 'm', 'p')
       )
  LOOP
    EXECUTE format('DROP TYPE IF EXISTS %I.%I CASCADE', objeto.schemaname, objeto.nome);
  END LOOP;

  -- Funções restantes (as que não caíram junto com as tabelas).
  FOR objeto IN
    SELECT n.nspname AS schemaname,
           p.proname AS nome,
           pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
  LOOP
    EXECUTE format(
      'DROP FUNCTION IF EXISTS %I.%I(%s) CASCADE',
      objeto.schemaname, objeto.nome, objeto.args
    );
  END LOOP;
END;
$$;

-- Extensão usada pelos UUIDs: recriada pelo SETUP_COMPLETO.sql. Fica, porque
-- pode estar em uso por outros schemas do mesmo projeto.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 2. Bucket de anexos (arquivos e metadados).
--    Apagar o bucket não apaga os arquivos no storage; para isso, o caminho é o
--    painel (Storage > sifau-anexos > esvaziar) ou a API. Aqui a tabela de
--    objetos some, então os arquivos ficam sem referência — esvazie o bucket
--    antes, se quiser espaço de volta.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'storage' AND tablename = 'buckets') THEN
    DELETE FROM storage.objects WHERE bucket_id = 'sifau-anexos';
    DELETE FROM storage.buckets WHERE id = 'sifau-anexos';
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Contas. O SIFAU usa `auth.users` como fonte de identidade; sem apagar
--    aqui, as pessoas antigas voltariam no próximo cadastro com o mesmo id.
--    O gatilho `on_auth_user_created_fiscal` já foi embora no passo 1 (estava
--    em `public`), então nenhuma linha nova de perfil é criada no caminho.
-- ----------------------------------------------------------------------------
-- `auth.sessions` / `auth.refresh_tokens` são de versões diferentes do GoTrue:
-- o bloco só apaga o que existir neste projeto, para o script servir em
-- qualquer instalação (inclusive no simulador dos testes).
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['auth.sessions', 'auth.refresh_tokens', 'auth.identities']
  LOOP
    IF to_regclass(tabela) IS NOT NULL THEN
      EXECUTE format('DELETE FROM %s', tabela);
    END IF;
  END LOOP;
END;
$$;

DELETE FROM auth.users;

-- ----------------------------------------------------------------------------
-- 4. Conferência: o resultado esperado é um schema `public` vazio.
-- ----------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')  AS tabelas_restantes,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public')                                 AS funcoes_restantes,
  (SELECT count(*) FROM auth.users)                             AS contas_restantes;
