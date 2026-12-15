import { useEffect, useState } from 'react';
import {
  Activity, Ban, CalendarDays, CheckCircle, ClipboardCheck,
  FileText, Loader2, MessageSquare, Phone, RefreshCw, ShieldCheck,
  UserCheck, UserRound, UserX, X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { AUDIT_COLUMNS, INSPECTION_COLUMNS, OCCURRENCE_COLUMNS } from '@/lib/columns';
import { OS_COLUMNS } from '@/lib/fluxoOS';
import type { Auditoria, Occurrence, OrdemServico, Vistoria } from '@/lib/types';
import { useModalFocus } from '@/lib/useModalFocus';
import type { FiscalWithStatus } from './useAdminData';

type DocumentoResumo = {
  id: string;
  tipo_documento: string;
  titulo: string | null;
  arquivo_nome: string | null;
  criado_em: string;
};
type BanResumo = { reason: string | null; ban_type: 'temporary' | 'permanent'; banned_at: string; expires_at: string | null };
type PerfilAtividade = {
  ocorrencias: { itens: Occurrence[]; total: number | null; erro: boolean };
  vistorias: { itens: Vistoria[]; total: number | null; erro: boolean };
  ordens: { itens: OrdemServico[]; total: number | null; erro: boolean };
  auditoria: { itens: Auditoria[]; total: number | null; erro: boolean };
  documentos: { itens: DocumentoResumo[]; total: number | null; erro: boolean };
  ban: BanResumo | null;
  erroBan: boolean;
};

const DATA_VAZIA: PerfilAtividade = {
  ocorrencias: { itens: [], total: null, erro: false },
  vistorias: { itens: [], total: null, erro: false },
  ordens: { itens: [], total: null, erro: false },
  auditoria: { itens: [], total: null, erro: false },
  documentos: { itens: [], total: null, erro: false },
  ban: null,
  erroBan: false,
};

function combinarPagina<T>(anterior: { itens: T[]; total: number | null; erro: boolean }, novos: T[], total: number | null, pagina: number, erro: boolean) {
  return {
    itens: pagina === 0 ? novos : [...anterior.itens, ...novos],
    total: total ?? anterior.total,
    erro,
  };
}

function dataHora(valor: string | null | undefined): string {
  if (!valor) return 'Data não informada';
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? 'Data não informada' : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Recife' });
}

function ResultadoLista({ titulo, total, carregados, erro, vazio, children }: {
  titulo: string; total: number | null; carregados: number; erro: boolean; vazio: string; children: React.ReactNode;
}) {
  return (
    <section className="fiscal-profile-section">
      <div className="fiscal-profile-section-heading">
        <h3>{titulo}</h3>
        <span>{erro ? 'Indisponível' : total === null ? '—' : `${total} no total`}</span>
      </div>
      {erro && <p className="fiscal-profile-empty" role="alert">Não foi possível consultar esta página do histórico. Tente atualizar os dados.</p>}
      {!erro && total === 0 ? <p className="fiscal-profile-empty">{vazio}</p>
        : carregados > 0 && <ul className="fiscal-profile-activity">{children}</ul>}
      {!erro && total !== null && total > carregados && <p className="fiscal-profile-caption">Exibindo {carregados} dos {total} registros, dos mais recentes para os mais antigos.</p>}
    </section>
  );
}

export function FiscalProfileModal({
  fiscal, onClose, onOpenChat, onToggleActive, onBan, onUnban,
}: {
  fiscal: FiscalWithStatus;
  onClose: () => void;
  onOpenChat: () => void;
  onToggleActive: () => void;
  onBan: () => void;
  onUnban: () => void;
}) {
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(onClose);
  const [atividade, setAtividade] = useState(DATA_VAZIA);
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const [pagina, setPagina] = useState(0);
  const telefoneTel = fiscal.telefone.replace(/[^\d+]/g, '');

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;
    setCarregando(true);
    const consulta = async () => {
      const [ocorrencias, vistorias, ordens, auditoria, documentos, ban] = await Promise.all([
        supabase.from('ocorrencias').select(OCCURRENCE_COLUMNS, { count: 'exact' })
          .or(`fiscal_registrou.eq.${fiscal.id},fiscal_designado.eq.${fiscal.id}`)
          .order('created_at', { ascending: false }).range(pagina * 15, pagina * 15 + 14).abortSignal(controller.signal),
        supabase.from('vistorias').select(INSPECTION_COLUMNS, { count: 'exact' })
          .eq('fiscal_id', fiscal.id).order('created_at', { ascending: false }).range(pagina * 15, pagina * 15 + 14).abortSignal(controller.signal),
        supabase.from('ordens_servico').select(OS_COLUMNS, { count: 'exact' })
          .or(`fiscal_abertura.eq.${fiscal.id},fiscal_designado.eq.${fiscal.id}`)
          .order('emitida_em', { ascending: false }).range(pagina * 15, pagina * 15 + 14).abortSignal(controller.signal),
        supabase.from('auditoria').select(AUDIT_COLUMNS, { count: 'exact' })
          .eq('fiscal_id', fiscal.id).order('created_at', { ascending: false }).range(pagina * 15, pagina * 15 + 14).abortSignal(controller.signal),
        supabase.from('documentos').select('id, tipo_documento, titulo, arquivo_nome, criado_em', { count: 'exact' })
          .eq('fiscal_id', fiscal.id).order('criado_em', { ascending: false }).range(pagina * 15, pagina * 15 + 14).abortSignal(controller.signal),
        supabase.from('banned_users').select('reason, ban_type, banned_at, expires_at')
          .eq('id', fiscal.id).limit(1).abortSignal(controller.signal),
      ]);
      if (!ativo || controller.signal.aborted) return;
      setAtividade((atual) => ({
        ocorrencias: combinarPagina(atual.ocorrencias, (ocorrencias.data ?? []) as Occurrence[], ocorrencias.count, pagina, Boolean(ocorrencias.error)),
        vistorias: combinarPagina(atual.vistorias, (vistorias.data ?? []) as Vistoria[], vistorias.count, pagina, Boolean(vistorias.error)),
        ordens: combinarPagina(atual.ordens, (ordens.data ?? []) as OrdemServico[], ordens.count, pagina, Boolean(ordens.error)),
        auditoria: combinarPagina(atual.auditoria, (auditoria.data ?? []) as Auditoria[], auditoria.count, pagina, Boolean(auditoria.error)),
        documentos: combinarPagina(atual.documentos, (documentos.data ?? []) as DocumentoResumo[], documentos.count, pagina, Boolean(documentos.error)),
        ban: ban.error ? null : (ban.data?.[0] as BanResumo | undefined) ?? null,
        erroBan: Boolean(ban.error),
      }));
    };
    void consulta().catch((erro: unknown) => {
      if (ativo && !controller.signal.aborted) {
        console.error('Não foi possível carregar o histórico do fiscal:', erro);
        setAtividade((atual) => ({
          ocorrencias: { ...atual.ocorrencias, erro: true },
          vistorias: { ...atual.vistorias, erro: true },
          ordens: { ...atual.ordens, erro: true },
          auditoria: { ...atual.auditoria, erro: true },
          documentos: { ...atual.documentos, erro: true },
          ban: atual.ban,
          erroBan: true,
        }));
      }
    }).finally(() => { if (ativo && !controller.signal.aborted) setCarregando(false); });
    return () => { ativo = false; controller.abort(); };
  }, [fiscal.id, tentativa, pagina]);

  const temMaisAtividades = !carregando && (
    (!atividade.ocorrencias.erro && atividade.ocorrencias.total !== null && atividade.ocorrencias.itens.length < atividade.ocorrencias.total)
    || (!atividade.vistorias.erro && atividade.vistorias.total !== null && atividade.vistorias.itens.length < atividade.vistorias.total)
    || (!atividade.ordens.erro && atividade.ordens.total !== null && atividade.ordens.itens.length < atividade.ordens.total)
    || (!atividade.auditoria.erro && atividade.auditoria.total !== null && atividade.auditoria.itens.length < atividade.auditoria.total)
    || (!atividade.documentos.erro && atividade.documentos.total !== null && atividade.documentos.itens.length < atividade.documentos.total)
  );

  return (
    <div className="modal-overlay fiscal-profile-overlay" onClick={onClose}>
      <section
        className="fiscal-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fiscal-profile-title"
        ref={containerRef}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="fiscal-profile-header">
          <div className="fiscal-profile-avatar" aria-hidden="true"><UserRound size={24} /></div>
          <div className="fiscal-profile-heading">
            <p>Perfil do fiscal</p>
            <h2 id="fiscal-profile-title">{fiscal.nome}</h2>
            <span>{fiscal.email}</span>
          </div>
          <button className="icon-button" type="button" aria-label="Fechar perfil" onClick={onClose}><X size={20} /></button>
        </header>

        <div className="fiscal-profile-body">
          <section className="fiscal-profile-info" aria-label="Dados cadastrais">
            <div><span>Telefone</span><a href={telefoneTel ? `tel:${telefoneTel}` : undefined}><Phone size={14} />{fiscal.telefone || 'Não informado'}</a></div>
            <div><span>Área de atuação</span><b>{fiscal.especialidade || 'Não informada'}</b></div>
            <div><span>Bairro / região</span><b>{fiscal.bairro || 'Não informado'}</b></div>
            <div><span>Cadastro</span><b><CalendarDays size={14} />{dataHora(fiscal.created_at)}</b></div>
            <div><span>Situação</span><b className={fiscal.ativo ? 'is-active' : 'is-suspended'}>{fiscal.ativo ? 'Ativo' : 'Suspenso'} · {fiscal.is_online ? 'Online' : 'Offline'}</b></div>
            {atividade.ban && <div className="fiscal-profile-ban-info"><span>Banimento</span><b>{atividade.ban.ban_type === 'permanent' ? 'Permanente' : `Temporário · ${atividade.ban.expires_at ? `até ${dataHora(atividade.ban.expires_at)}` : 'sem expiração informada'}`}</b>{atividade.ban.reason && <small>Motivo: {atividade.ban.reason}</small>}</div>}
            {atividade.erroBan && <p className="fiscal-profile-caption">Não foi possível consultar os detalhes do banimento.</p>}
          </section>

          <div className="fiscal-profile-summary" aria-label="Resumo de atividades">
            <div><Activity size={17} /><b>{atividade.ocorrencias.total ?? '—'}</b><span>ocorrências relacionadas</span></div>
            <div><ClipboardCheck size={17} /><b>{atividade.vistorias.total ?? '—'}</b><span>vistorias feitas</span></div>
            <div><FileText size={17} /><b>{atividade.ordens.total ?? '—'}</b><span>ordens de serviço</span></div>
            <div><ShieldCheck size={17} /><b>{atividade.documentos.total ?? '—'}</b><span>documentos</span></div>
          </div>

          {carregando ? <div className="fiscal-profile-loading" role="status"><Loader2 className="spin" size={20} />Carregando histórico de atividades...</div> : (
            <div className="fiscal-profile-history">
              <ResultadoLista titulo="Ocorrências registradas ou atribuídas" total={atividade.ocorrencias.total} carregados={atividade.ocorrencias.itens.length} erro={atividade.ocorrencias.erro} vazio="Nenhuma ocorrência relacionada a este fiscal foi encontrada.">
                {atividade.ocorrencias.itens.map((item) => <li key={item.id}>
                  <span><b>{item.categoria} · {item.status}</b><small>{item.fiscal_registrou === fiscal.id ? 'Registrada pelo fiscal' : 'Designada ao fiscal'} · {item.bairro}</small></span>
                  <time>{dataHora(item.created_at)}</time>
                </li>)}
              </ResultadoLista>
              <ResultadoLista titulo="Vistorias realizadas" total={atividade.vistorias.total} carregados={atividade.vistorias.itens.length} erro={atividade.vistorias.erro} vazio="Nenhuma vistoria registrada.">
                {atividade.vistorias.itens.map((item) => <li key={item.id}>
                  <span><b>{item.acao_tomada} · ocorrência {item.ocorrencia_id.slice(0, 8)}</b><small>{item.laudo || 'Sem laudo informado'}{item.numero_processo ? ` · Processo ${item.numero_processo}` : ''}</small></span>
                  <time>{dataHora(item.chegada_at || item.created_at)}</time>
                </li>)}
              </ResultadoLista>
              <ResultadoLista titulo="Ordens de serviço" total={atividade.ordens.total} carregados={atividade.ordens.itens.length} erro={atividade.ordens.erro} vazio="Nenhuma ordem de serviço relacionada.">
                {atividade.ordens.itens.map((item) => <li key={item.id}>
                  <span><b>{item.numero} · {item.status}</b><small>{item.fiscal_abertura === fiscal.id ? 'Aberta pelo fiscal' : 'Designada ao fiscal'} · {item.descricao}</small></span>
                  <time>{dataHora(item.emitida_em)}</time>
                </li>)}
              </ResultadoLista>
              <ResultadoLista titulo="Alterações de status registradas" total={atividade.auditoria.total} carregados={atividade.auditoria.itens.length} erro={atividade.auditoria.erro} vazio="Nenhuma alteração registrada na trilha de auditoria.">
                {atividade.auditoria.itens.map((item) => <li key={item.id}>
                  <span><b>{item.status_anterior ? `${item.status_anterior} → ` : ''}{item.status_novo}</b><small>Ocorrência {item.ocorrencia_id.slice(0, 8)}{item.observacao ? ` · ${item.observacao}` : ''}</small></span>
                  <time>{dataHora(item.created_at)}</time>
                </li>)}
              </ResultadoLista>
              <ResultadoLista titulo="Documentos enviados" total={atividade.documentos.total} carregados={atividade.documentos.itens.length} erro={atividade.documentos.erro} vazio="Nenhum documento registrado.">
                {atividade.documentos.itens.map((item) => <li key={item.id}>
                  <span><b>{item.titulo || item.arquivo_nome || item.tipo_documento}</b><small>{item.tipo_documento}</small></span>
                  <time>{dataHora(item.criado_em)}</time>
                </li>)}
              </ResultadoLista>
              {temMaisAtividades && <button type="button" className="fiscal-profile-more" onClick={() => setPagina((atual) => atual + 1)}>
                Carregar os próximos registros
              </button>}
            </div>
          )}
          <p className="fiscal-profile-caption">O histórico pode ser expandido até incluir todos os registros. O chat abre a conversa administrativa já existente.</p>
        </div>

        <footer className="fiscal-profile-actions">
          <button type="button" className="action-button chat" onClick={onOpenChat}><MessageSquare size={17} />Mensagem</button>
          <button type="button" className={`action-button ${fiscal.ativo ? 'ban' : 'unban'}`} onClick={onToggleActive}>
            {fiscal.ativo ? <UserX size={17} /> : <UserCheck size={17} />}{fiscal.ativo ? 'Suspender' : 'Reativar'}
          </button>
          {fiscal.is_banned
            ? <button type="button" className="action-button unban" onClick={onUnban}><CheckCircle size={17} />Desbanir</button>
            : <button type="button" className="action-button ban" onClick={onBan}><Ban size={17} />Banir</button>}
          <button type="button" className="icon-button" onClick={() => { setPagina(0); setTentativa((n) => n + 1); }} disabled={carregando} aria-label="Atualizar histórico" title="Atualizar histórico"><RefreshCw size={17} /></button>
        </footer>
      </section>
    </div>
  );
}
