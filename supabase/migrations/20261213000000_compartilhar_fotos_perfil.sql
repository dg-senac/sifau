-- ============================================================================
-- Retratos circulares compartilhados entre a equipe
-- ============================================================================
-- Cada arquivo continua no bucket privado. Fiscais ativos recebem leitura
-- somente do caminho exato de retrato; fotos de campo, documentos e anexos
-- permanecem isolados. A administração mantém a leitura global já existente.
-- O diretório entrega apenas o caminho de foto, nunca URLs assinadas persistidas.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS anexos_storage_select ON storage.objects;
CREATE POLICY anexos_storage_select ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'sifau-anexos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_read_message_attachment(name)
      OR (
        public.is_active_fiscal()
        AND (storage.foldername(name))[2] = 'perfil'
        AND name = (storage.foldername(name))[1] || '/perfil/foto-perfil.jpg'
      )
    )
  );

-- A função já serve o diretório de equipe para fiscais ativos e administradores.
-- Como a lista de retorno muda, ela precisa ser descartada antes da recriação.
DROP FUNCTION IF EXISTS public.get_fiscal_directory();
CREATE FUNCTION public.get_fiscal_directory()
RETURNS TABLE (
  id uuid, nome text, bairro text, especialidade text, foto_perfil text,
  ativo boolean, email text, created_at timestamptz, last_seen timestamptz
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
    SELECT f.id, f.nome, f.bairro, f.especialidade, f.foto_perfil, f.ativo,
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

COMMIT;
