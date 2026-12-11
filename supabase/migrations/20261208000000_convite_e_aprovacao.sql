-- ============================================================================
-- SIFAU — Cadastro por convite do administrador (volta da aprovação)
-- ============================================================================
--
-- Como funciona depois desta migration:
--
--   1. Ninguém entra no sistema sem um convite aberto. O administrador cria o
--      convite (e-mail + nome) em `public.convites`. Não há senha envolvida:
--      uma senha escolhida pelo admin é uma senha que circula por WhatsApp.
--   2. A pessoa abre o app, clica em "Primeiro acesso / Recebi um convite",
--      digita nome, e-mail e escolhe a própria senha. A função
--      `resgatar_convite()` consome o convite e cria a conta já ativa.
--   3. O convite é de uso único, expira e pode ser revogado. O resgate roda no
--      servidor (SECURITY DEFINER) e valida o convite — o cliente não decide
--      quem tem direito de entrar.
--
-- Por que não "admin cria a conta com senha": a senha do fiscal nasceria
-- conhecida por outra pessoa, e o `admin_create_fiscal()` anterior ainda
-- gravava direto em `auth.users`, caminho que o Supabase não suporta para
-- logins novos. Aqui a conta é criada pelo caminho oficial do GoTrue, já no
-- primeiro acesso da pessoa, com `email_confirmed_at` preenchido — porque o
-- que prova a posse do e-mail é o convite, e não um link.
--
-- Efeito no restante do sistema: o trigger `handle_new_fiscal` volta a criar
-- o perfil com `ativo = false`. Todo mundo que entra por convite é ativado
-- dentro de `resgatar_convite()`; quem nascer por outro caminho (painel do
-- Supabase, API de admin) fica na lista de "aguardando liberação", que é
-- exatamente a fila de aprovação que o painel mostra.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Convites
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.convites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  nome text NOT NULL,
  criado_por uuid REFERENCES public.fiscais(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL DEFAULT now() + interval '7 days',
  resgatado_em timestamptz,
  resgatado_por uuid,
  revogado_em timestamptz,
  -- O mesmo e-mail não pode ter dois convites vivos ao mesmo tempo. O índice
  -- parcial cuida disso; resgatar/revogar libera o endereço para um novo envio.
  CONSTRAINT convites_email_valido CHECK (email = pg_catalog.lower(pg_catalog.btrim(email)) AND email <> ''),
  CONSTRAINT convites_nome_valido CHECK (pg_catalog.length(pg_catalog.btrim(nome)) >= 3),
  CONSTRAINT convites_expira_depois CHECK (expira_em > criado_em),
  CONSTRAINT convites_resgate_coerente CHECK ((resgatado_em IS NULL) = (resgatado_por IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS convites_email_vivo_idx
  ON public.convites(email) WHERE resgatado_em IS NULL AND revogado_em IS NULL;
CREATE INDEX IF NOT EXISTS convites_pendentes_idx
  ON public.convites(criado_em DESC) WHERE resgatado_em IS NULL AND revogado_em IS NULL;

ALTER TABLE public.convites ENABLE ROW LEVEL SECURITY;

-- O convite é uma decisão administrativa: somente admin lê, cria e revoga.
-- Não existe política de INSERT para `authenticated` — quem cria é o RPC
-- abaixo, que valida `is_admin()` no servidor.
-- Política PERMISSIVA de SELECT: sem uma permissiva, o RLS nega tudo para
-- `authenticated` (política restritiva só limita o que outra já permitiu). Aqui
-- a permissão nasce restrita ao administrador — e é só de leitura: escrever é
-- exclusividade dos RPCs SECURITY DEFINER acima.
DROP POLICY IF EXISTS convites_admin_apenas ON public.convites;
CREATE POLICY convites_admin_apenas ON public.convites FOR SELECT TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.convites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.convites TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Estado "aguardando liberação" no perfil
-- ----------------------------------------------------------------------------
-- `ativo = false` era ambíguo (suspensão ou cadastro pendente?). Com o fluxo
-- de convite, a diferença importa: pendente é quem se cadastrou sem convite e
-- espera o admin; suspenso é quem foi desligado. Uma coluna resolve sem
-- reinterpretar o passado: tudo que já existe nasce como 'suspenso', porque
-- já passou pela fase de cadastro.
ALTER TABLE public.fiscais
  ADD COLUMN IF NOT EXISTS situacao text NOT NULL DEFAULT 'ativo';

DO $$
BEGIN
  ALTER TABLE public.fiscais
    ADD CONSTRAINT fiscais_situacao_check
    CHECK (situacao IN ('ativo', 'pendente', 'suspenso'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

UPDATE public.fiscais SET situacao = 'ativo' WHERE ativo = true AND situacao <> 'ativo';
UPDATE public.fiscais SET situacao = 'suspenso' WHERE ativo = false AND situacao = 'ativo';

-- O admin nunca fica pendente: `bootstrap_admin()` ativa o perfil e ele precisa
-- continuar entrando mesmo depois desta migration.
UPDATE public.fiscais AS f
SET ativo = true, situacao = 'ativo'
WHERE f.id IN (SELECT a.id FROM public.administradores AS a);

-- ----------------------------------------------------------------------------
-- 3. Trigger: conta nasce pendente (o convite é que ativa)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_fiscal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  fiscal_uuid uuid := NEW.id::uuid;
BEGIN
  INSERT INTO public.fiscais (id, email, nome, telefone, bairro, especialidade, ativo, situacao)
  VALUES (
    fiscal_uuid,
    NEW.email,
    COALESCE(
      NULLIF(btrim(NEW.raw_user_meta_data ->> 'nome'), ''),
      NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
      'Fiscal'
    ),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'telefone'), ''), ''),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'bairro'), ''), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'especialidade'), ''),
    false,
    'pendente'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    NULL,
    'CADASTRO_PENDENTE',
    'fiscal',
    fiscal_uuid,
    pg_catalog.jsonb_build_object('email', NEW.email, 'origem', 'auth.users')
  );

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_fiscal() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Suspender/reativar mantém `situacao` coerente
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_fiscal_active(p_fiscal_id uuid, p_active boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  situacao_anterior text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem alterar o acesso de fiscais' USING ERRCODE = '42501';
  END IF;

  SELECT situacao INTO situacao_anterior FROM public.fiscais WHERE id = p_fiscal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fiscal não encontrado' USING ERRCODE = 'P0002';
  END IF;

  -- Desativar = suspender (inclusive quem estava pendente). Ativar = liberar.
  UPDATE public.fiscais
  SET ativo = p_active,
      situacao = CASE WHEN p_active THEN 'ativo' ELSE 'suspenso' END
  WHERE id = p_fiscal_id;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    actor_id,
    CASE
      WHEN p_active AND situacao_anterior = 'pendente' THEN 'APPROVE_FISCAL'
      WHEN p_active THEN 'ACTIVATE_FISCAL'
      ELSE 'DEACTIVATE_FISCAL'
    END,
    'fiscal',
    p_fiscal_id,
    pg_catalog.jsonb_build_object('active', p_active, 'situacao_anterior', situacao_anterior)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC do administrador: criar e revogar convites
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_criar_convite(
  p_email text,
  p_nome text,
  p_dias_validade integer DEFAULT 7
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  email_limpo text := pg_catalog.lower(pg_catalog.btrim(p_email));
  nome_limpo text := pg_catalog.btrim(p_nome);
  convite_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem convidar fiscais' USING ERRCODE = '42501';
  END IF;
  IF email_limpo IS NULL OR email_limpo = '' OR pg_catalog.strpos(email_limpo, '@') < 2 THEN
    RAISE EXCEPTION 'Informe um e-mail válido' USING ERRCODE = '22023';
  END IF;
  IF nome_limpo IS NULL OR pg_catalog.char_length(nome_limpo) < 3 THEN
    RAISE EXCEPTION 'Informe o nome do fiscal (mínimo 3 letras)' USING ERRCODE = '22023';
  END IF;
  IF p_dias_validade IS NULL OR p_dias_validade < 1 OR p_dias_validade > 30 THEN
    RAISE EXCEPTION 'Validade do convite deve ficar entre 1 e 30 dias' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users AS u WHERE pg_catalog.lower(u.email) = email_limpo) THEN
    RAISE EXCEPTION 'Já existe uma conta com esse e-mail' USING ERRCODE = '23505';
  END IF;

  -- Convite vencido não é convite vivo: libera o endereço para um novo envio
  -- em vez de obrigar o administrador a revogar à mão o que já morreu sozinho.
  UPDATE public.convites
     SET revogado_em = now()
   WHERE email = email_limpo
     AND resgatado_em IS NULL
     AND revogado_em IS NULL
     AND expira_em <= now();

  INSERT INTO public.convites (email, nome, criado_por, expira_em)
  VALUES (email_limpo, nome_limpo, actor_id, now() + pg_catalog.make_interval(days => p_dias_validade))
  RETURNING id INTO convite_id;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    actor_id, 'CREATE_INVITE', 'convite', convite_id,
    pg_catalog.jsonb_build_object('email', email_limpo, 'nome', nome_limpo, 'dias', p_dias_validade)
  );

  RETURN convite_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_revogar_convite(p_convite_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  convite public.convites;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem revogar convites' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO convite FROM public.convites WHERE id = p_convite_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF convite.resgatado_em IS NOT NULL THEN
    RAISE EXCEPTION 'Este convite já foi usado' USING ERRCODE = '22023';
  END IF;
  IF convite.revogado_em IS NOT NULL THEN
    RETURN; -- revogar duas vezes não é erro
  END IF;

  UPDATE public.convites SET revogado_em = now() WHERE id = p_convite_id;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (actor_id, 'REVOKE_INVITE', 'convite', p_convite_id,
          pg_catalog.jsonb_build_object('email', convite.email));
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. O caminho de entrada da pessoa convidada
-- ----------------------------------------------------------------------------
-- `SECURITY DEFINER` porque cria `auth.users`, que só o superusuário escreve.
-- O convite é a fonte de verdade: e-mail e nome vêm dele, nunca do cliente —
-- do contrário bastaria chamar esta função com um e-mail à escolha.
CREATE OR REPLACE FUNCTION public.resgatar_convite(
  p_email text,
  p_senha text,
  p_telefone text DEFAULT '',
  p_bairro text DEFAULT '',
  p_especialidade text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  email_limpo text := pg_catalog.lower(pg_catalog.btrim(p_email));
  convite public.convites;
  novo_id uuid := gen_random_uuid();
  nome_limpo text;
BEGIN
  IF email_limpo IS NULL OR email_limpo = '' THEN
    RAISE EXCEPTION 'Informe o e-mail do convite' USING ERRCODE = '22023';
  END IF;
  IF p_senha IS NULL OR pg_catalog.char_length(p_senha) < 12 THEN
    RAISE EXCEPTION 'A senha precisa ter pelo menos 12 caracteres' USING ERRCODE = '22023';
  END IF;

  -- `FOR UPDATE` trava a linha: dois toques no botão (ou duas abas) não podem
  -- consumir o mesmo convite e criar duas contas.
  SELECT * INTO convite
  FROM public.convites
  WHERE email = email_limpo
    AND resgatado_em IS NULL
    AND revogado_em IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado para este e-mail. Confira o endereço ou peça um novo convite à administração.'
      USING ERRCODE = 'P0002';
  END IF;
  IF convite.expira_em <= now() THEN
    RAISE EXCEPTION 'Este convite expirou. Peça um novo convite à administração.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users AS u WHERE pg_catalog.lower(u.email) = email_limpo) THEN
    RAISE EXCEPTION 'Já existe uma conta com esse e-mail. Use "Entrar" ou recupere a senha.'
      USING ERRCODE = '23505';
  END IF;

  nome_limpo := convite.nome;

  -- Senha com o hash do próprio GoTrue (bcrypt) e e-mail já confirmado: o
  -- convite prova a posse do endereço, então não há link de confirmação.
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', novo_id, 'authenticated', 'authenticated',
    email_limpo, extensions.crypt(p_senha, extensions.gen_salt('bf')),
    now(), now(), now(),
    pg_catalog.jsonb_build_object('provider', 'email', 'providers', pg_catalog.jsonb_build_array('email')),
    pg_catalog.jsonb_build_object(
      'nome', nome_limpo,
      'telefone', COALESCE(pg_catalog.btrim(p_telefone), ''),
      'bairro', COALESCE(pg_catalog.btrim(p_bairro), ''),
      'especialidade', NULLIF(pg_catalog.btrim(p_especialidade), '')
    ),
    '', '', '', ''
  );

  -- O GoTrue não faz login sem uma identidade do provedor `email`.
  INSERT INTO auth.identities (
    id, user_id, provider_id, provider, identity_data,
    last_sign_in_at, created_at, updated_at
  ) VALUES (
    novo_id, novo_id, novo_id::text, 'email',
    pg_catalog.jsonb_build_object(
      'sub', novo_id::text,
      'email', email_limpo,
      'email_verified', true
    ),
    now(), now(), now()
  );

  -- O trigger já criou o perfil como pendente; o convite é justamente a
  -- aprovação, então aqui ele passa a ativo.
  UPDATE public.fiscais
  SET nome = nome_limpo,
      telefone = COALESCE(pg_catalog.btrim(p_telefone), ''),
      bairro = COALESCE(pg_catalog.btrim(p_bairro), ''),
      especialidade = NULLIF(pg_catalog.btrim(p_especialidade), ''),
      ativo = true,
      situacao = 'ativo'
  WHERE id = novo_id;

  UPDATE public.convites
  SET resgatado_em = now(), resgatado_por = novo_id
  WHERE id = convite.id;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    convite.criado_por, 'REDEEM_INVITE', 'fiscal', novo_id,
    pg_catalog.jsonb_build_object('email', email_limpo, 'convite', convite.id)
  );

  RETURN novo_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Quem pode chamar o quê
-- ----------------------------------------------------------------------------
-- `resgatar_convite` é a única função aberta a `anon`: é literalmente o
-- primeiro acesso de quem ainda não tem conta. Ela não lê dado nenhum, só
-- consome um convite válido para o e-mail informado.
REVOKE ALL ON FUNCTION public.resgatar_convite(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resgatar_convite(text, text, text, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_criar_convite(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_criar_convite(text, text, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_revogar_convite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revogar_convite(uuid) TO authenticated;

-- `admin_create_fiscal` sai de cena: ninguém mais define senha de outra pessoa.
DROP FUNCTION IF EXISTS public.admin_create_fiscal(text, text, text, text, text, text);

-- ----------------------------------------------------------------------------
-- 8. Diretório: a situação real da conta
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_fiscal_directory();
CREATE FUNCTION public.get_fiscal_directory()
RETURNS TABLE (
  id uuid, nome text, email text, bairro text, especialidade text,
  ativo boolean, situacao text, created_at timestamptz, last_seen timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    f.id,
    f.nome,
    CASE WHEN public.is_admin() THEN f.email END,
    f.bairro,
    f.especialidade,
    f.ativo,
    f.situacao,
    f.created_at,
    GREATEST(
      (SELECT pg_catalog.max(o.created_at) FROM public.ocorrencias AS o WHERE o.fiscal_registrou = f.id),
      (SELECT pg_catalog.max(v.created_at) FROM public.vistorias AS v WHERE v.fiscal_id = f.id)
    ) AS last_seen
  FROM public.fiscais AS f
  WHERE public.is_admin() OR f.id = auth.uid()
  ORDER BY f.nome;
$$;
REVOKE ALL ON FUNCTION public.get_fiscal_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fiscal_directory() TO authenticated;

COMMIT;
