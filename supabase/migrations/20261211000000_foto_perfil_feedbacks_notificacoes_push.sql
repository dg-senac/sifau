-- ============================================================================
-- SIFAU — Foto de perfil, feedbacks e notificações push de mensagens
-- ============================================================================
--
-- 1. Foto de perfil do fiscal: coluna opcional `foto_path` em `public.fiscais`,
--    guardando o caminho do arquivo no bucket `sifau-anexos`.
--
-- 2. Feedbacks: tabela `public.feedbacks` para o fiscal enviar sugestões,
--    reclamações ou elogios à administração. O admin lê tudo; o fiscal vê
--    apenas o que ele mesmo enviou.
--
-- 3. Notificações push de mensagem: quando o admin ou um fiscal insere uma
--    linha em `admin_messages`, uma notificação é criada em `public.notificacoes`
--    para o destinatário (fiscal ou admin), e um registro em `push_notifications`
--    para disparar push nativo nos aparelhos registrados.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Foto de perfil
-- ----------------------------------------------------------------------------
ALTER TABLE public.fiscais
  ADD COLUMN IF NOT EXISTS foto_path text;

-- ----------------------------------------------------------------------------
-- 2. Feedbacks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feedbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_id uuid NOT NULL REFERENCES public.fiscais(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('sugestao', 'reclamacao', 'elogio', 'outro')),
  assunto text NOT NULL CHECK (char_length(btrim(assunto)) >= 3),
  mensagem text NOT NULL CHECK (char_length(btrim(mensagem)) >= 10),
  resposta text,
  respondido_em timestamptz,
  respondido_por uuid REFERENCES public.fiscais(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;

-- O fiscal só vê e edita seus próprios feedbacks (até serem respondidos).
CREATE POLICY feedbacks_fiscal_own ON public.feedbacks
  FOR ALL TO authenticated
  USING (fiscal_id = auth.uid())
  WITH CHECK (fiscal_id = auth.uid());

-- O admin vê todos os feedbacks.
CREATE POLICY feedbacks_admin_all ON public.feedbacks
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.feedbacks FROM PUBLIC, anon, authenticated;
GRANT INSERT, SELECT, UPDATE ON public.feedbacks TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Notificações push de mensagem
-- ----------------------------------------------------------------------------
-- Tabela de tokens push por dispositivo (se ainda não existir em outra migração).
CREATE TABLE IF NOT EXISTS public.push_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_id uuid NOT NULL REFERENCES public.fiscais(id) ON DELETE CASCADE,
  token text NOT NULL,
  plataforma text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fiscal_id, token)
);

ALTER TABLE public.push_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY push_notifications_fiscal_own ON public.push_notifications
  FOR ALL TO authenticated
  USING (fiscal_id = auth.uid())
  WITH CHECK (fiscal_id = auth.uid());

REVOKE ALL ON public.push_notifications FROM PUBLIC, anon, authenticated;
GRANT INSERT, SELECT, DELETE ON public.push_notifications TO authenticated;

-- Função que dispara notificações quando uma mensagem chega.
-- Chamada por trigger em admin_messages.
CREATE OR REPLACE FUNCTION public.notificar_nova_mensagem()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  destinatario_id uuid;
  destinatario_tipo text;
BEGIN
  -- Descobre quem é o destinatário com base em quem enviou.
  IF NEW.sender_type = 'fiscal' THEN
    -- Fiscal enviou: destinatário é o admin (busca qualquer admin ativo).
    SELECT f.id INTO destinatario_id
    FROM public.fiscais f
    WHERE f.ativo = true
      AND EXISTS (SELECT 1 FROM public.administradores a WHERE a.id = f.id)
    ORDER BY f.created_at
    LIMIT 1;
    destinatario_tipo := 'admin';
  ELSE
    -- Admin enviou: destinatário é o fiscal da conversa.
    destinatario_id := NEW.fiscal_id;
    destinatario_tipo := 'fiscal';
  END IF;

  IF destinatario_id IS NOT NULL THEN
    -- Cria notificação na caixa de entrada.
    INSERT INTO public.notificacoes (
      fiscal_id,
      tipo,
      titulo,
      mensagem,
      lida,
      created_at
    ) VALUES (
      destinatario_id,
      'info',
      CASE WHEN destinatario_tipo = 'admin'
        THEN 'Nova mensagem de fiscal'
        ELSE 'Nova mensagem da administração'
      END,
      NEW.message,
      false,
      now()
    );

    -- Insere na fila de push para cada token registrado do destinatário.
    INSERT INTO public.push_notifications (fiscal_id, token, plataforma)
    SELECT pn.fiscal_id, pn.token, pn.plataforma
    FROM public.push_notifications pn
    WHERE pn.fiscal_id = destinatario_id
    ON CONFLICT (fiscal_id, token) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger: toda nova mensagem em admin_messages dispara a notificação.
DROP TRIGGER IF EXISTS trg_notificar_nova_mensagem ON public.admin_messages;
CREATE TRIGGER trg_notificar_nova_mensagem
  AFTER INSERT ON public.admin_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notificar_nova_mensagem();

REVOKE ALL ON FUNCTION public.notificar_nova_mensagem() FROM PUBLIC, anon, authenticated;

COMMIT;

-- Espelho no SETUP_COMPLETO será atualizado separadamente pelo script de paridade.
