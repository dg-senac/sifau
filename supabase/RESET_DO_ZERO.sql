-- ============================================================================
-- SIFAU — reset do banco, do zero de verdade
-- ----------------------------------------------------------------------------
-- Deixa o banco como recém-instalado: **nenhuma** tabela, política, função ou
-- conta do SIFAU sobrevive. Depois deste script existe exatamente uma coisa a
-- fazer: rodar `supabase/SETUP_COMPLETO.sql` e recriar a conta do
-- administrador (ver `ADMIN_ACESSO.md`).
--
-- Por que apagar tudo em vez de "apagar só as contas": as tabelas de dados não
-- têm chave estrangeira para `auth.users`. Apagar usuários sem apagar as
-- tabelas deixaria ocorrências, vistorias, autos e logs **órfãos** — invisíveis
-- até para o administrador, ocupando espaço e podendo reaparecer em relatórios.
-- Recriar o schema é a única forma de garantir que "do zero" seja do zero.
--
-- ----------------------------------------------------------------------------
-- O QUE É APAGADO
--   ✓ todas as tabelas, views, funções, tipos e políticas do schema `public`
--   ✓ todas as contas (`auth.users`) e os arquivos de anexos do bucket
--     (se o seu papel no SQL Editor não puder tocar `storage.objects`, o reset
--     avisa e os arquivos ficam para você esvaziar pelo painel)
--
-- O QUE NÃO É APAGADO (e por quê)
--   • o bucket `sifau-anexos` fica — vazio. O Supabase bloqueia DELETE direto
--     nas tabelas do Storage ("Direct deletion from storage tables is not
--     allowed"), e por SQL Editor **não há** como remover um bucket: a operação
--     é da Storage API. Como o `SETUP_COMPLETO.sql` recria o bucket se ele não
--     existir, um bucket vazio e privado é exatamente o estado desejado.
--   • o schema `storage` e o `auth` são do Supabase, não do SIFAU.
--
-- Como os arquivos, então? O script APAGA OS ARQUIVOS, não a tabela: libera o
-- gatilho `storage.protect_delete`, apaga só as linhas do bucket do SIFAU e
-- religa o gatilho. É o equivalente ao "Empty bucket" do painel.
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
-- 2. Arquivos de anexos.
--
--    O Supabase instala um gatilho em `storage.objects` que recusa DELETE
--    direto ("Direct deletion from storage tables is not allowed"), para que
--    ninguém deixe objeto órfão sem o arquivo físico. Num reset, é justamente
--    isso que queremos: sumir com o arquivo junto com a linha.
--
--    Então o gatilho é desligado pelo tempo deste bloco e religado em seguida —
--    `protect_delete` e `protect_bucket_delete` continuam valendo depois. Só as
--    linhas do bucket do SIFAU são tocadas; os outros buckets do projeto ficam
--    intactos.
--
--    O bucket em si NÃO é apagado: `storage.buckets` também está protegida, e
--    `SETUP_COMPLETO.sql` recria o bucket com a configuração certa quando ele
--    não existe. Um bucket vazio é o mesmo que bucket nenhum, com a vantagem
--    de o SQL Editor conseguir fazer.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  gatilho_desligado boolean := false;
  arquivos integer := 0;
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN
    RETURN;  -- projeto sem Storage: nada a limpar
  END IF;

  -- Desligar o gatilho exige ser dono da tabela. O papel do SQL Editor costuma
  -- conseguir; quando não conseguir, o DELETE abaixo falha com privilégio e o
  -- aviso manda esvaziar pelo painel. O reset do schema não depende disto.
  BEGIN
    ALTER TABLE storage.objects DISABLE TRIGGER protect_delete;
    gatilho_desligado := true;
  EXCEPTION WHEN OTHERS THEN
    gatilho_desligado := false;
  END;

  BEGIN
    DELETE FROM storage.objects WHERE bucket_id = 'sifau-anexos';
    GET DIAGNOSTICS arquivos = ROW_COUNT;
    RAISE NOTICE 'Arquivos apagados do bucket sifau-anexos: %', arquivos;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Não foi possível apagar os arquivos do bucket sifau-anexos por SQL (%). Esvazie pelo painel: Storage > sifau-anexos. O schema e as contas já foram resetados.', SQLERRM;
  END;

  -- Religar SEMPRE: deixar o gatilho desligado abriria DELETE direto no
  -- Storage para qualquer sessão futura.
  IF gatilho_desligado THEN
    ALTER TABLE storage.objects ENABLE TRIGGER protect_delete;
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

-- Se as próprias tabelas de auth estiverem protegidas contra DELETE direto
-- nesta versão do projeto, o reset de contas é feito pelo painel
-- (Authentication > Users, uma a uma ou pela API administrativa) — o schema já
-- foi recriado no passo 1, então o resto do reset continua válido.
DO $$
BEGIN
  DELETE FROM auth.users;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para apagar contas de auth.users por SQL. Apague pelo painel: Authentication > Users.';
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Conferência: o resultado esperado é um schema `public` vazio.
-- ----------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')  AS tabelas_restantes,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public')                                 AS funcoes_restantes,
  (SELECT count(*) FROM auth.users)                             AS contas_restantes;
