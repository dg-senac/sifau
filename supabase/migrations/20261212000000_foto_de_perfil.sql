-- ============================================================================
-- Foto de perfil do fiscal: caminho no bucket, nunca o arquivo
-- ============================================================================
-- O cartão "Minha Conta" da tela de perfil mostra a foto do fiscal, com a
-- inicial do nome quando ainda não há foto. A foto mora no bucket privado
-- `sifau-anexos`, no caminho fixo `{fiscal_id}/perfil/foto-perfil.jpg`, e a
-- linha de `public.fiscais` guarda só esse caminho — a mesma regra das fotos
-- de campo: arquivo vai para o bucket, banco guarda o caminho.
--
-- Nenhuma política nova de bucket é necessária: o primeiro nível do caminho
-- é o id do fiscal, então as políticas `anexos_storage_*` já autorizam o
-- dono a subir, trocar e ler a própria foto, e as políticas restritivas de
-- conta ativa e de arquivo preservado de OS não bloqueiam esse caminho.
--
-- Segura de aplicar em banco em uso: só acrescenta coluna anulável, sem
-- tocar em dado existente. Aplicar depois de
-- 20261207000000_cadastro_por_admin_e_series_mensais.sql.
-- ============================================================================

ALTER TABLE public.fiscais
  ADD COLUMN IF NOT EXISTS foto_perfil text;

COMMENT ON COLUMN public.fiscais.foto_perfil IS
  'Caminho da foto de perfil no bucket sifau-anexos: {fiscal_id}/perfil/foto-perfil.jpg (nunca o arquivo).';

-- O perfil edita a própria foto, junto com nome, telefone, bairro,
-- especialidade e as preferências de aviso. A coluna `ativo` continua
-- exclusiva do administrador (via `set_fiscal_active`).
REVOKE UPDATE ON public.fiscais FROM authenticated;
GRANT UPDATE (nome, telefone, bairro, especialidade, notif_atribuicao, notif_sla, foto_perfil)
  ON public.fiscais TO authenticated;

-- A mesma guarda das fotos vale aqui: sem ela, um cliente fora do app volta
-- a gravar base64 na coluna e o banco volta a crescer sem ninguém ver.
DROP TRIGGER IF EXISTS trg_fiscais_foto_perfil_sem_base64 ON public.fiscais;
CREATE TRIGGER trg_fiscais_foto_perfil_sem_base64
  BEFORE INSERT OR UPDATE OF foto_perfil ON public.fiscais
  FOR EACH ROW EXECUTE FUNCTION public.reject_inline_base64('foto_perfil');
