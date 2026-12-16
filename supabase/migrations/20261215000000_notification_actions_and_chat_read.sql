-- Add a precise link from a notification to its administrative message. This
-- allows marking the sender-side message read without guessing by text/time.
ALTER TABLE public.notificacoes
  ADD COLUMN IF NOT EXISTS admin_message_id uuid
  REFERENCES public.admin_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS notificacoes_admin_message_idx
  ON public.notificacoes(admin_message_id)
  WHERE admin_message_id IS NOT NULL;

-- Fiscal deletion only affects their own inbox rows; conversation messages and
-- all other records remain untouched.
DROP POLICY IF EXISTS notifications_delete_own ON public.notificacoes;
CREATE POLICY notifications_delete_own ON public.notificacoes
  FOR DELETE TO authenticated
  USING (fiscal_id = auth.uid() AND public.is_active_fiscal());
GRANT DELETE ON public.notificacoes TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_on_admin_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.sender_type = 'admin' AND NEW.fiscal_id IS NOT NULL THEN
    INSERT INTO public.notificacoes
      (fiscal_id, ocorrencia_id, admin_message_id, tipo, titulo, mensagem)
    VALUES (
      NEW.fiscal_id,
      NULL,
      NEW.id,
      'info',
      'Nova mensagem da administração',
      CASE
        WHEN NULLIF(btrim(NEW.message), '') IS NULL
          THEN 'Você recebeu uma mensagem. Toque para abrir a conversa.'
        ELSE left(btrim(NEW.message), 240)
      END
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_on_admin_message() FROM PUBLIC, anon, authenticated;

-- Return only names of fiscal actors represented in recent resolution audits;
-- inactive historical actors remain identifiable without exposing all profiles.
CREATE OR REPLACE FUNCTION public.get_recent_resolution_fiscals()
RETURNS TABLE (id uuid, nome text)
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
    SELECT DISTINCT f.id, f.nome
    FROM public.fiscais AS f
    JOIN public.auditoria AS a ON a.fiscal_id = f.id
    WHERE a.status_novo = 'Resolvida'
      AND a.created_at >= now() - interval '3 days';
END;
$$;
REVOKE ALL ON FUNCTION public.get_recent_resolution_fiscals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_resolution_fiscals() TO authenticated;
