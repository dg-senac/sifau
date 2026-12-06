-- Painel agregado no banco (mesmo corpo do SETUP_COMPLETO.sql).
BEGIN;

-- Painel: uma chamada substitui o download de todas as ocorrências para contar
-- categorias e montar o ranking de fiscais. Antes, o Dashboard paginava a
-- tabela inteira no cliente; com centenas de registros isso era lento no
-- celular e trazia dado de que a tela não precisa. O resultado respeita a RLS
-- de quem chama (SECURITY INVOKER), então cada fiscal vê só as próprias contas
-- e o administrador vê o panorama do município.
CREATE OR REPLACE FUNCTION public.get_dashboard_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  painel jsonb;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.ocorrencias),
    'resolvidas', (SELECT count(*) FROM public.ocorrencias WHERE status = 'Resolvida'),
    'atrasadas', (
      SELECT count(*) FROM public.ocorrencias
      WHERE sla_deadline < now() AND status NOT IN ('Resolvida', 'Arquivada')
    ),
    'escalonadas', (SELECT count(*) FROM public.ocorrencias WHERE status = 'Escalonada'),
    'categorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('categoria', c.categoria, 'total', c.total) ORDER BY c.total DESC, c.categoria)
      FROM (
        SELECT categoria, count(*) AS total
        FROM public.ocorrencias
        GROUP BY categoria
      ) AS c
    ), '[]'::jsonb),
    'ranking', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'nome', f.nome,
          'resolvidas', COALESCE(r.resolvidas, 0),
          'total', COALESCE(r.total, 0)
        ) ORDER BY COALESCE(r.resolvidas, 0) DESC, f.nome
      )
      FROM public.fiscais AS f
      JOIN (
        SELECT fiscal_designado, count(*) AS total,
               count(*) FILTER (WHERE status = 'Resolvida') AS resolvidas
        FROM public.ocorrencias
        WHERE fiscal_designado IS NOT NULL
        GROUP BY fiscal_designado
      ) AS r ON r.fiscal_designado = f.id
      WHERE public.is_admin() OR f.id = actor_id
    ), '[]'::jsonb)
  ) INTO painel;

  RETURN painel;
END;
$$;
REVOKE ALL ON FUNCTION public.get_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_stats() TO authenticated;

COMMIT;
