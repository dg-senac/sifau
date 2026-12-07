-- ============================================================================
-- Acesso por criação do administrador + sinais de uso nas contas
-- ============================================================================
-- Seguro de aplicar em banco em uso: não apaga registros, não reescreve
-- ocorrências nem trilha de auditoria. Só troca regras de acesso e adiciona
-- índice e função de leitura.
--
-- Aplicar depois de 20261206000000_dashboard_stats.sql.
-- ============================================================================
BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Cadastro público fechado
-- ----------------------------------------------------------------------------
-- Antes: qualquer pessoa com o endereço do app criava conta e o perfil entrava
-- como pendente (`ativo = false`) até um administrador aprovar no painel.
-- Agora quem cria conta é o administrador — no Supabase Auth ou no próprio
-- painel — e o perfil já nasce ativo, sem fila de aprovação.
--
-- Nada é aberto para a API do app: `auth.users` só recebe INSERT pelo painel
-- do Supabase, pelo endpoint administrativo (service_role) ou pelo painel do
-- SIFAU via `admin_create_fiscal()` (item 3). A regra de ouro continua: sem
-- conta criada por um administrador, ninguém entra.
CREATE OR REPLACE FUNCTION public.handle_new_fiscal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.fiscais (id, email, nome, telefone, bairro, especialidade, ativo)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NULLIF(btrim(NEW.raw_user_meta_data ->> 'nome'), ''),
      NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
      'Fiscal'
    ),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'telefone'), ''), ''),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'bairro'), ''), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'especialidade'), ''),
    true
  )
  ON CONFLICT (id) DO NOTHING;

  -- Contas criadas pelo admin não têm segundo passo: o painel já mostra a
  -- equipe inteira, e a ativação não é mais uma etapa de cadastro.
  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    NULL,
    'CADASTRO_ATIVADO',
    'fiscal',
    NEW.id,
    pg_catalog.jsonb_build_object('email', NEW.email, 'origem', 'auth.users')
  );

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_fiscal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created_fiscal ON auth.users;
CREATE TRIGGER on_auth_user_created_fiscal
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_fiscal();

-- ----------------------------------------------------------------------------
-- 2. Ninguém ativa a própria conta — nem quem está inativo
-- ----------------------------------------------------------------------------
-- A política de UPDATE permitia ao próprio fiscal alterar qualquer coluna,
-- inclusive `ativo`. Com a aprovação fora do fluxo, isso viraria autoaprovação
-- se um administrador desativasse alguém. Privilegio por coluna: o perfil
-- edita nome, telefone, bairro, especialidade e as preferências de aviso; a
-- coluna `ativo` passa a ser exclusiva do administrador (via
-- `set_fiscal_active`, que roda como dono da tabela).
REVOKE UPDATE ON public.fiscais FROM authenticated;
GRANT UPDATE (nome, telefone, bairro, especialidade, notif_atribuicao, notif_sla)
  ON public.fiscais TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Criar conta pelo painel (substitui a fila de aprovação)
-- ----------------------------------------------------------------------------
-- A conta nasce no Supabase Auth por este caminho administrativo e o trigger
-- do item 1 cria o perfil já ativo. Só administrador executa.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.admin_create_fiscal(
  p_email text,
  p_nome text,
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
  actor_id uuid := auth.uid();
  novo_id uuid := extensions.gen_random_uuid();
  email_limpo text := pg_catalog.lower(pg_catalog.btrim(p_email));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem criar contas' USING ERRCODE = '42501';
  END IF;
  IF email_limpo IS NULL OR email_limpo = '' OR pg_catalog.strpos(email_limpo, '@') = 0 THEN
    RAISE EXCEPTION 'Informe um e-mail válido' USING ERRCODE = '22023';
  END IF;
  IF p_nome IS NULL OR pg_catalog.btrim(p_nome) = '' THEN
    RAISE EXCEPTION 'Informe o nome do fiscal' USING ERRCODE = '22023';
  END IF;
  IF p_senha IS NULL OR pg_catalog.char_length(p_senha) < 12 THEN
    RAISE EXCEPTION 'A senha inicial precisa ter pelo menos 12 caracteres' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users AS u WHERE pg_catalog.lower(u.email) = email_limpo) THEN
    RAISE EXCEPTION 'Já existe uma conta com esse e-mail' USING ERRCODE = '23505';
  END IF;

  -- E-mail já confirmado e identidade com a mesma senha do login por senha:
  -- a pessoa entra direto, sem depender de e-mail de confirmação. O painel
  -- mostra "troque a senha" para o administrador entregar uma senha própria.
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
      'nome', pg_catalog.btrim(p_nome),
      'telefone', COALESCE(pg_catalog.btrim(p_telefone), ''),
      'bairro', COALESCE(pg_catalog.btrim(p_bairro), ''),
      'especialidade', NULLIF(pg_catalog.btrim(p_especialidade), '')
    ),
    '', '', '', ''
  );

  -- `auth.identities.id` é text NOT NULL no Supabase e não tem default: sem
  -- esta coluna o INSERT falha e a conta inteira é desfeita pela transação.
  INSERT INTO auth.identities (
    id, user_id, provider_id, provider, identity_data,
    last_sign_in_at, created_at, updated_at
  ) VALUES (
    novo_id::text, novo_id, novo_id::text, 'email',
    pg_catalog.jsonb_build_object(
      'sub', novo_id::text,
      'email', email_limpo,
      'email_verified', true
    ),
    now(), now(), now()
  );

  UPDATE public.fiscais
  SET nome = pg_catalog.btrim(p_nome),
      telefone = COALESCE(pg_catalog.btrim(p_telefone), ''),
      bairro = COALESCE(pg_catalog.btrim(p_bairro), ''),
      especialidade = NULLIF(pg_catalog.btrim(p_especialidade), ''),
      ativo = true
  WHERE id = novo_id;

  INSERT INTO public.admin_logs (admin_id, action, target_type, target_id, details)
  VALUES (
    actor_id,
    'CREATE_FISCAL',
    'fiscal',
    novo_id,
    pg_catalog.jsonb_build_object('email', email_limpo, 'nome', pg_catalog.btrim(p_nome))
  );

  RETURN novo_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_create_fiscal(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_fiscal(text, text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Sinais de uso na listagem da equipe
-- ----------------------------------------------------------------------------
-- O painel precisa distinguir "conta recém-criada" de "conta esquecida": o
-- campo `last_seen` recebe o último registro feito pelo fiscal (qualquer
-- módulo), sem expor nada que o administrador já não veja pela RLS.
-- A assinatura mudou (entram `email`, `created_at` e `last_seen`): o Postgres
-- recusa CREATE OR REPLACE nesse caso, então a função é recriada. Nada perde
-- dado — são apenas parâmetros de leitura.
DROP FUNCTION IF EXISTS public.get_fiscal_directory();

CREATE OR REPLACE FUNCTION public.get_fiscal_directory()
RETURNS TABLE (
  id uuid, nome text, bairro text, especialidade text, ativo boolean,
  email text, created_at timestamptz, last_seen timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (public.is_admin() OR public.is_active_fiscal()) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT f.id, f.nome, f.bairro, f.especialidade, f.ativo,
           CASE WHEN public.is_admin() THEN f.email END,
           f.created_at,
           GREATEST(
             (SELECT pg_catalog.max(o.created_at) FROM public.ocorrencias AS o WHERE o.fiscal_registrou = f.id),
             (SELECT pg_catalog.max(v.created_at) FROM public.vistorias AS v WHERE v.fiscal_id = f.id)
           ) AS last_seen
    FROM public.fiscais AS f
    WHERE (f.ativo = true AND public.is_eligible_fiscal(f.id))
       OR f.id = auth.uid()
       OR public.is_admin()
    ORDER BY f.nome;
END;
$$;
REVOKE ALL ON FUNCTION public.get_fiscal_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fiscal_directory() TO authenticated;

-- Índices para os gráficos mensais e para o `last_seen` acima.
CREATE INDEX IF NOT EXISTS ocorrencias_fiscal_created_idx
  ON public.ocorrencias(fiscal_registrou, created_at DESC);
CREATE INDEX IF NOT EXISTS ocorrencias_created_idx
  ON public.ocorrencias(created_at DESC);
CREATE INDEX IF NOT EXISTS vistorias_fiscal_created_idx
  ON public.vistorias(fiscal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS autos_created_idx
  ON public.autos_infracao(created_at DESC);
CREATE INDEX IF NOT EXISTS ordens_servico_emitida_idx
  ON public.ordens_servico(emitida_em DESC);

-- ----------------------------------------------------------------------------
-- 5. Series mensais do painel (gráficos)
-- ----------------------------------------------------------------------------
-- Uma chamada devolve, por mês (últimos N meses, em Recife):
--   * volume  — registros criados, por módulo e por situação;
--   * fiscais — por fiscal: registros, resolvidas, vistorias, autos e valor.
-- SECURITY INVOKER: cada pessoa vê o que a RLS dela permite. O administrador
-- vê o panorama; um fiscal comum veria apenas as próprias linhas.
CREATE OR REPLACE FUNCTION public.get_dashboard_monthly(p_meses integer DEFAULT 6)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  inicio date;
  painel jsonb;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_meses IS NULL OR p_meses < 1 OR p_meses > 24 THEN
    RAISE EXCEPTION 'Número de meses fora da faixa (1 a 24)' USING ERRCODE = '22023';
  END IF;

  inicio := pg_catalog.date_trunc(
    'month',
    (pg_catalog.now() AT TIME ZONE 'America/Recife') - pg_catalog.make_interval(months => p_meses - 1)
  )::date;

  WITH serie AS (
    SELECT pg_catalog.generate_series(0, p_meses - 1) AS passo
  ), meses AS (
    -- Cada mês tem piso e teto próprios, já convertidos do fuso de Recife para
    -- `timestamptz`. Usar o início do mês seguinte como piso deixaria a janela
    -- vazia — foi o que aconteceu antes de o teste de contagem existir.
    SELECT
      (inicio + pg_catalog.make_interval(months => passo))::date AS inicio_mes,
      ((inicio + pg_catalog.make_interval(months => passo))::date
        AT TIME ZONE 'America/Recife') AS inicio_ts,
      ((inicio + pg_catalog.make_interval(months => passo + 1))::date
        AT TIME ZONE 'America/Recife') AS fim_ts,
      (inicio + pg_catalog.make_interval(months => passo + 1))::date AS proximo_mes
    FROM serie
  ), ocorrencias_mes AS (
    SELECT
      pg_catalog.date_trunc('month', o.created_at AT TIME ZONE 'America/Recife')::date AS mes,
      pg_catalog.count(*) AS total,
      pg_catalog.count(*) FILTER (WHERE o.status = 'Resolvida') AS resolvidas
    FROM public.ocorrencias AS o
    WHERE o.created_at >= (inicio::timestamp AT TIME ZONE 'America/Recife')
    GROUP BY 1
  ), volumes AS (
    SELECT m.inicio_mes AS mes,
      (SELECT pg_catalog.count(*) FROM public.ocorrencias AS o WHERE o.created_at >= m.inicio_ts AND o.created_at < m.fim_ts) AS ocorrencias,
      (SELECT pg_catalog.count(*) FROM public.vistorias AS v WHERE v.created_at >= m.inicio_ts AND v.created_at < m.fim_ts) AS vistorias,
      (SELECT pg_catalog.count(*) FROM public.autos_infracao AS a WHERE a.created_at >= m.inicio_ts AND a.created_at < m.fim_ts) AS autos,
      (SELECT pg_catalog.count(*) FROM public.ordens_servico AS s WHERE s.emitida_em >= m.inicio_ts AND s.emitida_em < m.fim_ts) AS os,
      (SELECT pg_catalog.count(*) FROM public.ocorrencias AS r WHERE r.created_at >= m.inicio_ts AND r.created_at < m.fim_ts AND r.status <> 'Resolvida') AS pendentes,
      (SELECT pg_catalog.count(*) FROM public.ocorrencias AS e WHERE e.created_at >= m.inicio_ts AND e.created_at < m.fim_ts AND e.status = 'Escalonada') AS escalonadas
    FROM meses AS m
  ), fiscais_por_mes AS (
    SELECT pg_catalog.date_trunc('month', o.created_at AT TIME ZONE 'America/Recife')::date AS mes,
           o.fiscal_registrou AS fiscal_id, o.id AS ocorrencia_id, o.status
    FROM public.ocorrencias AS o
    WHERE o.created_at >= (inicio::timestamp AT TIME ZONE 'America/Recife')
  ), vistorias_por_mes AS (
    SELECT pg_catalog.date_trunc('month', v.created_at AT TIME ZONE 'America/Recife')::date AS mes,
           v.fiscal_id
    FROM public.vistorias AS v
    WHERE v.created_at >= (inicio::timestamp AT TIME ZONE 'America/Recife')
  ), autos_mes AS (
    SELECT pg_catalog.date_trunc('month', a.created_at AT TIME ZONE 'America/Recife')::date AS mes,
           -- O auto não guarda o fiscal: quem responde por ele é o autor do
           -- registro na ocorrência de origem. Sem ocorrência, fica sem dono.
           app.fiscal_registrou AS fiscal_id,
           a.valor_multa
    FROM public.autos_infracao AS a
    LEFT JOIN public.ocorrencias AS app ON app.id = a.ocorrencia_id
    WHERE a.created_at >= (inicio::timestamp AT TIME ZONE 'America/Recife')
  )
  SELECT pg_catalog.jsonb_build_object(
    'meses', p_meses,
    'inicio', inicio,
    'volume', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'mes', v.mes,
        'ocorrencias', v.ocorrencias,
        'resolvidas', COALESCE(om.resolvidas, 0),
        'pendentes', v.pendentes,
        'escalonadas', v.escalonadas,
        'vistorias', v.vistorias,
        'autos', v.autos,
        'os', v.os
      ) ORDER BY v.mes)
      FROM volumes AS v
      LEFT JOIN ocorrencias_mes AS om ON om.mes = v.mes
    ), '[]'::jsonb),
    'status', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'mes', v.mes,
        'resolvidas', COALESCE(om.resolvidas, 0),
        'pendentes', v.pendentes,
        'escalonadas', v.escalonadas
      ) ORDER BY v.mes)
      FROM volumes AS v
      LEFT JOIN ocorrencias_mes AS om ON om.mes = v.mes
    ), '[]'::jsonb),
    'fiscais', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'mes', f.mes,
        'nome', fi.nome,
        'registros', f.registros,
        'resolvidas', f.resolvidas,
        'vistorias', COALESCE(vi.vistorias, 0),
        'autos', COALESCE(au.autos, 0),
        'valor', COALESCE(au.valor, 0)
      ) ORDER BY f.mes, f.registros DESC)
      FROM (
        SELECT mes, fiscal_id,
               pg_catalog.count(*) AS registros,
               pg_catalog.count(*) FILTER (WHERE status = 'Resolvida') AS resolvidas
        FROM fiscais_por_mes
        GROUP BY mes, fiscal_id
      ) AS f
      JOIN public.fiscais AS fi ON fi.id = f.fiscal_id
      LEFT JOIN (
        SELECT mes, fiscal_id, pg_catalog.count(*) AS vistorias
        FROM vistorias_por_mes
        GROUP BY mes, fiscal_id
      ) AS vi ON vi.mes = f.mes AND vi.fiscal_id = f.fiscal_id
      LEFT JOIN (
        SELECT mes, fiscal_id, pg_catalog.count(*) AS autos, pg_catalog.sum(valor_multa) AS valor
        FROM autos_mes
        WHERE fiscal_id IS NOT NULL
        GROUP BY mes, fiscal_id
      ) AS au ON au.mes = f.mes AND au.fiscal_id = f.fiscal_id
      WHERE public.is_admin() OR f.fiscal_id = actor_id
    ), '[]'::jsonb),
    'fiscais_sem_registro', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'nome', f.nome,
        'criado_em', f.created_at
      ) ORDER BY f.nome)
      FROM public.fiscais AS f
      WHERE f.ativo = true
        AND public.is_admin()
        AND NOT EXISTS (
          SELECT 1 FROM public.ocorrencias AS o
          WHERE o.fiscal_registrou = f.id
            AND o.created_at >= (inicio::timestamp AT TIME ZONE 'America/Recife')
        )
    ), '[]'::jsonb)
  ) INTO painel;

  RETURN painel;
END;
$$;
REVOKE ALL ON FUNCTION public.get_dashboard_monthly(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_monthly(integer) TO authenticated;

COMMIT;
