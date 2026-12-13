-- Notifica o fiscal quando a administração envia mensagem no chat direto.
-- A tabela `notificacoes` já alimenta a tela, o badge e o webhook de push.

CREATE OR REPLACE FUNCTION public.notify_on_admin_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.sender_type = 'admin' AND NEW.fiscal_id IS NOT NULL THEN
    INSERT INTO public.notificacoes (fiscal_id, ocorrencia_id, tipo, titulo, mensagem)
    VALUES (
      NEW.fiscal_id,
      NULL,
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

DROP TRIGGER IF EXISTS trg_notify_admin_message ON public.admin_messages;
CREATE TRIGGER trg_notify_admin_message
  AFTER INSERT ON public.admin_messages
  FOR EACH ROW
  WHEN (NEW.sender_type = 'admin')
  EXECUTE FUNCTION public.notify_on_admin_message();
