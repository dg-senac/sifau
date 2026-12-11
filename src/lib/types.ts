export type Fiscal = {
  id: string;
  nome: string;
  email: string;
  telefone: string;
  bairro: string;
  especialidade?: string | null;
  ativo: boolean;
  /**
   * `pendente` = cadastrou-se mas o administrador ainda não liberou;
   * `suspenso` = foi desligado depois de aprovado. `ativo` continua sendo o
   * que as políticas do banco checam — `situacao` é o rótulo que explica
   * *por que* a conta está fora.
   */
  situacao?: 'ativo' | 'pendente' | 'suspenso';
  created_at?: string;
  notif_atribuicao?: boolean;
  notif_sla?: boolean;
  foto_path?: string | null;
};

export type Occurrence = {
  id: string;
  categoria: string;
  subcategoria: string;
  descricao: string;
  status: string;
  urgencia: string;
  bairro: string;
  endereco: string;
  latitude: number | null;
  longitude: number | null;
  sla_deadline: string;
  created_at: string;
  fiscal_registrou: string;
  fiscal_designado?: string | null;
  /**
   * Fotos da ocorrência, em base64. Presente apenas em consultas que pedem a
   * coluna de propósito — as telas de lista e de detalhe não a solicitam, e
   * nenhuma tela exibe esse conteúdo hoje. Ver `lib/columns.ts`.
   */
  fotos?: string[];
};

export type Vistoria = {
  id: string;
  ocorrencia_id: string;
  fiscal_id: string;
  chegada_at: string;
  chegada_latitude: number;
  chegada_longitude: number;
  laudo: string;
  acao_tomada: string;
  valor_multa: number | null;
  numero_processo: string | null;
  /**
   * Fotos "depois", em base64. Só existe em consultas que pedem a coluna de
   * propósito; não é exibida em nenhuma tela. Ver `lib/columns.ts`.
   */
  fotos_depois?: string[];
  created_at: string;
};

export type OrdemServico = {
  id: string;
  numero: string;
  origem: string;
  ocorrencia_id?: string | null;
  requerente: string;
  fiscal_abertura: string;
  fiscal_designado?: string | null;
  apoio_operacional: boolean;
  orgao_apoio?: string | null;
  descricao: string;
  legislacao: string[];
  endereco: string;
  latitude: number | null;
  longitude: number | null;
  emitida_em: string;
  prazo_resposta: string;
  status: string;
};

export type Auditoria = {
  id: string;
  ocorrencia_id: string;
  status_anterior: string | null;
  status_novo: string;
  fiscal_id: string;
  created_at: string;
  latitude: number | null;
  longitude: number | null;
  observacao: string | null;
};

export type AutoInfracao = {
  id: string;
  os_id: string | null;
  ocorrencia_id: string | null;
  tipo_infracao: string;
  artigo_legal: string;
  valor_base: number;
  valor_multa: number;
  motivo: string;
  autuado_nome: string;
  autuado_documento: string;
  /**
   * Assinatura manuscrita do autuado, em base64. Não é exibida na listagem de
   * autos e só vem em consultas que pedem a coluna de propósito.
   */
  assinatura_autuado?: string | null;
  ciencia: (typeof SCIENCE_TYPES)[number];
  testemunha_nome: string | null;
  pagamento: (typeof PAYMENT_STATUSES)[number];
  vencimento: string;
  created_at: string;
};

export type Exportacao = {
  id: string;
  fiscal_id: string;
  hash: string;
  descricao: string;
  quantidade: number;
  created_at: string;
};

export type Notificacao = {
  id: string;
  fiscal_id: string;
  ocorrencia_id: string | null;
  tipo: 'atribuicao' | 'sla' | 'status' | 'info';
  titulo: string;
  mensagem: string;
  lida: boolean;
  created_at: string;
};

export const CATEGORIES = [
  'Buraco na via',
  'Iluminação pública',
  'Poluição sonora',
  'Entulho / lixo irregular',
  'Poda de árvore / risco de queda',
  'Vazamento de água / esgoto',
  'Ocupação irregular de calçada',
  'Sinalização de trânsito danificada',
  'Comércio/obra sem licença',
] as const;

export const SUBCATEGORIES: Record<string, string[]> = {
  'Buraco na via': ['Asfalto', 'Calçada', 'Tampa de bueiro'],
  'Iluminação pública': ['Lâmpada apagada', 'Poste danificado', 'Fiação exposta'],
  'Poluição sonora': ['Estabelecimento', 'Evento', 'Residência'],
  'Entulho / lixo irregular': ['Descarte em via', 'Terreno baldio', 'Caçamba irregular'],
  'Poda de árvore / risco de queda': ['Risco de queda', 'Galhos na rede', 'Poda irregular'],
  'Vazamento de água / esgoto': ['Vazamento de água', 'Esgoto a céu aberto', 'Bueiro transbordando'],
  'Ocupação irregular de calçada': ['Comércio', 'Obra', 'Veículos'],
  'Sinalização de trânsito danificada': ['Placa', 'Semáforo', 'Faixa de pedestres'],
  'Comércio/obra sem licença': ['Comércio', 'Construção', 'Publicidade'],
};

export const OCCURRENCE_STATUSES = [
  'Aberta',
  'Triada',
  'Atribuída',
  'Em vistoria',
  'Resolvida',
  'Arquivada',
  'Escalonada',
] as const;

export const URGENCY_LEVELS = ['Baixa', 'Média', 'Alta', 'Crítica'] as const;

export const ACTIONS = ['Notificação', 'Multa', 'Encaminhamento', 'Orientação', 'Sem ação'] as const;

export const OS_STATUSES = ['Aberta', 'Em vistoria', 'Concluída', 'Cancelada'] as const;
export const OS_ORIGINS = ['Preventiva', 'Denúncia', 'Ofício', 'Comunicação Interna', 'Gestão'] as const;

export const SCIENCE_TYPES = ['Assinou', 'Recusou', 'Ausente'] as const;
export const PAYMENT_STATUSES = ['Pendente', 'Pago', 'Cancelado'] as const;

export const DOCUMENT_TYPES = ['foto', 'assinatura', 'documento', 'relatorio', 'auto_infracao'] as const;

export type Documento = {
  id: string;
  fiscal_id: string;
  ocorrencia_id: string | null;
  vistoria_id: string | null;
  ordem_servico_id: string | null;
  tipo_documento: (typeof DOCUMENT_TYPES)[number];
  titulo: string | null;
  descricao: string | null;
  /** Caminho do arquivo no bucket sifau-anexos — o arquivo não mora no banco. */
  arquivo_path: string;
  arquivo_nome: string | null;
  arquivo_tipo: string | null;
  arquivo_tamanho: number | null;
  ordem: number;
  metadados: Record<string, unknown>;
  criado_em: string;
  atualizado_em: string;
};

export type AssinaturaDigital = {
  id: string;
  fiscal_id: string;
  documento_id: string | null;
  assinatura_data: string;
  certificado_digital: string | null;
  certificado_valido: boolean;
  certificado_emissor: string | null;
  certificado_validade_inicio: string | null;
  certificado_validade_fim: string | null;
  hash_documento: string | null;
  ip_address: string | null;
  dispositivo_info: Record<string, unknown>;
  criado_em: string;
};

export type Screen =
  | 'home'
  | 'new'
  | 'inspection'
  | 'dashboard'
  | 'orders'
  | 'audit'
  | 'users'
  | 'more'
  | 'profile'
  | 'notifications'
  | 'messages'
  | 'feedback'
  | 'map'
  | 'documents'
  | 'admin';
