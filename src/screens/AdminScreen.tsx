import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, BarChart3, CheckCircle, Download, FileText, LogOut, RefreshCw,
  Info, Search, UserPlus, Users, XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { baixarArquivo, carregarPaginas, gerarArquivoRelatorio, type FormatoRelatorio } from '@/lib/relatorios';
import { COLUNAS_FISCAIS } from '@/lib/modelosRelatorios';
import { ExportarRelatorio } from '@/components/ExportarRelatorio';
import { AdminStats, FiscalCard } from './admin/AdminStats';
import { AdminChatModal } from './admin/AdminChatModal';
import { AdminBanModal } from './admin/AdminBanModal';
import { AdminLogsModal } from './admin/AdminLogsModal';
import { FiscalProfileModal } from './admin/FiscalProfileModal';
import { AdminNovaContaModal, type NovaConta } from './admin/AdminNovaContaModal';
import { useAdminData, type FiscalWithStatus } from './admin/useAdminData';
import { useAdminChat } from './admin/useAdminChat';
import { useAdminAcoes } from './admin/useAdminAcoes';
import { PainelGraficos } from './admin/PainelGraficos';
import { SifauSimbolo } from '@/components/Logo';

/**
 * Painel administrativo.
 *
 * A tela passou de 1.003 linhas para esta composição: consulta e agregação em
 * `admin/useAdminData`, conversa em `admin/useAdminChat`, ações e logs em
 * `admin/useAdminAcoes`, e a apresentação em `admin/AdminStats`,
 * `AdminChatModal`, `AdminBanModal` e `AdminLogsModal`. Aqui ficam só o
 * estado de interface (filtros, modais abertos) e a ligação entre as partes.
 */
export function AdminScreen() {
  const [actionMessage, setActionMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [selectedFiscal, setSelectedFiscal] = useState<FiscalWithStatus | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [showFiscalProfile, setShowFiscalProfile] = useState(false);
  const [showBanModal, setShowBanModal] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [mostrarExportacao, setMostrarExportacao] = useState(false);
  const [aba, setAba] = useState<'equipe' | 'graficos'>('equipe');
  const [mostrarNovaConta, setMostrarNovaConta] = useState(false);

  const {
    fiscais, stats, loading, refreshing, authorized, pageError, loadData, refresh,
  } = useAdminData();
  const {
    logs, loadLogs, setFiscalActive, criarFiscal, banUser, unbanUser, logout,
  } = useAdminAcoes(loadData, setActionMessage);
  const chat = useAdminChat(showChat ? selectedFiscal?.id : undefined, setActionMessage);

  // Filtro local: os dados já vieram agregados do banco.
  const filteredFiscais = useMemo(() => {
    let filtrados = fiscais;
    const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const busca = normalizar(searchTerm.trim());
    if (busca) {
      filtrados = filtrados.filter((fiscal) =>
        normalizar(fiscal.nome).includes(busca) ||
        normalizar(fiscal.email).includes(busca) ||
        normalizar(fiscal.bairro).includes(busca),
      );
    }
    if (statusFilter === 'online') filtrados = filtrados.filter((fiscal) => fiscal.is_online);
    else if (statusFilter === 'offline') filtrados = filtrados.filter((fiscal) => !fiscal.is_online);
    return filtrados;
  }, [fiscais, searchTerm, statusFilter]);

  useEffect(() => {
    if (!selectedFiscal) return;
    // Mantém o modal apontando para o fiscal atualizado (ex.: após suspensão).
    const atualizado = fiscais.find((fiscal) => fiscal.id === selectedFiscal.id);
    if (atualizado && atualizado !== selectedFiscal) setSelectedFiscal(atualizado);
  }, [fiscais, selectedFiscal]);

  const exportData = useCallback(async (formato: FormatoRelatorio | 'json') => {
    if (formato === 'json') return;
    const geradoEm = new Date();
    const [{ data: administradores }, dados] = await Promise.all([
      supabase.from('administradores').select('id'),
      carregarPaginas((inicio, fim) => supabase.from('fiscais')
        .select('id, nome, email, telefone, bairro, especialidade, ativo, created_at')
        .lte('created_at', geradoEm.toISOString()).order('created_at', { ascending: true }).order('id', { ascending: true }).range(inicio, fim)),
    ]);
    const idsAdministradores = new Set((administradores ?? []).map((admin) => admin.id));
    const apenasFiscais = dados.filter((fiscal) => !idsAdministradores.has(fiscal.id));
    baixarArquivo(await gerarArquivoRelatorio({
      titulo: 'Diretório de fiscais',
      nomeArquivo: 'fiscais_sifau',
      escopo: 'Todos os fiscais acessíveis ao administrador. Os filtros da tela não se aplicam a este arquivo. A situação indica se a conta está ativa ou suspensa; banimento é um controle separado.',
      colunas: COLUNAS_FISCAIS,
      linhas: apenasFiscais.map((fiscal) => ({ ...fiscal, situacao: fiscal.ativo ? 'Ativo' : 'Suspenso' })),
      geradoEm,
    }, formato));
  }, []);

  if (loading) {
    return (
      <div className="loading-screen">
        <RefreshCw className="spin" size={30} />
        <span>Carregando painel administrativo...</span>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h2>Área restrita</h2>
          <p className="muted">{pageError || 'Somente administradores podem acessar este painel.'}</p>
          <button className="ghost-button full" onClick={() => void logout()}>Encerrar sessão</button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-screen">
      <header className="admin-header">
        <div className="admin-brand">
          <SifauSimbolo tamanho={26} />
          <div>
            <h1>Painel Administrativo SIFAU</h1>
            <p>Gestão da equipe · consulta dos registros</p>
          </div>
        </div>
        <div className="admin-actions">
          <button onClick={() => void refresh()} disabled={refreshing} className="icon-button" aria-label="Atualizar dados">
            <RefreshCw className={refreshing ? 'spin' : ''} size={20} />
          </button>
          <button
            onClick={() => setMostrarExportacao((aberto) => !aberto)}
            className="icon-button"
            aria-label="Exportar fiscais"
            title="Exportar fiscais"
            aria-expanded={mostrarExportacao}
          >
            <Download size={20} />
          </button>
          <button
            onClick={() => setMostrarNovaConta(true)}
            className="primary-button small"
            aria-label="Criar nova conta de fiscal"
          >
            <UserPlus size={18} aria-hidden="true" /> Nova conta
          </button>
          <button
            onClick={() => { setShowLogs(true); void loadLogs(); }}
            className="icon-button"
            aria-label="Logs de atividades"
          >
            <FileText size={20} />
          </button>
          <button onClick={() => void logout()} className="icon-button logout" aria-label="Encerrar sessão">
            <LogOut size={20} />
          </button>
        </div>
      </header>
      {pageError && <div className="form-message" role="alert"><AlertTriangle size={16} />{pageError}</div>}
      {actionMessage && <div className="form-message" role="status" aria-live="polite"><AlertTriangle size={16} />{actionMessage}</div>}

      {mostrarExportacao && (
        <ExportarRelatorio
          titulo="Exportar fiscais"
          escopo="Lista completa de fiscais, independentemente da busca e dos filtros da tela. Contém dados pessoais: compartilhe somente com pessoas autorizadas."
          onExport={exportData}
        />
      )}

      <div className="admin-tabs" role="tablist" aria-label="Seções do painel">
        <button
          role="tab"
          aria-selected={aba === 'equipe'}
          className={aba === 'equipe' ? 'active' : ''}
          onClick={() => setAba('equipe')}
        >
          <Users size={17} aria-hidden="true" /> Equipe
        </button>
        <button
          role="tab"
          aria-selected={aba === 'graficos'}
          className={aba === 'graficos' ? 'active' : ''}
          onClick={() => setAba('graficos')}
        >
          <BarChart3 size={17} aria-hidden="true" /> Gráficos
        </button>
      </div>

      {aba === 'graficos' ? (
        <PainelGraficos />
      ) : (
        <>
        <AdminStats stats={stats} />

        <div className="admin-context-note" role="note">
          <Info size={17} aria-hidden="true" />
          <p><b>Gestão da equipe</b>Abra “Ver perfil completo” em um fiscal para consultar dados, atividades, chat e controles de acesso. Os registros ficam disponíveis para consulta, mas só o autor pode alterá-los.</p>
        </div>

        <div className="admin-filters">
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar por nome, email ou bairro..."
              aria-label="Buscar fiscal por nome, email ou bairro"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>
          <div className="filter-buttons" role="group" aria-label="Filtrar por situação">
            {([
              ['all', 'Todos'],
              ['online', 'Online'],
              ['offline', 'Offline'],
            ] as const).map(([valor, rotulo]) => (
              <button
                key={valor}
                className={statusFilter === valor ? 'active' : ''}
                aria-pressed={statusFilter === valor}
                onClick={() => setStatusFilter(valor)}
              >
                {valor === 'online' && <CheckCircle size={16} aria-hidden="true" />}
                {valor === 'offline' && <XCircle size={16} aria-hidden="true" />}
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="admin-results-summary" aria-live="polite">
          {filteredFiscais.length} {filteredFiscais.length === 1 ? 'fiscal encontrado' : 'fiscais encontrados'}
        </div>

        <div className="fiscal-list">
          {filteredFiscais.length === 0 ? (
            <div className="empty-state">
              <Search size={40} aria-hidden="true" />
              <p>{searchTerm.trim() || statusFilter !== 'all' ? 'Nenhum fiscal corresponde a esses filtros' : 'Nenhum fiscal cadastrado'}</p>
              {(searchTerm.trim() || statusFilter !== 'all') && (
                <button
                  className="ghost-button admin-clear-filters"
                  onClick={() => { setSearchTerm(''); setStatusFilter('all'); }}
                >
                  Limpar busca e filtros
                </button>
              )}
            </div>
          ) : (
            filteredFiscais.map((fiscal) => (
              <FiscalCard
                key={fiscal.id}
                fiscal={fiscal}
                onToggleActive={() => void setFiscalActive(fiscal, !fiscal.ativo)}
                onOpenChat={() => { setSelectedFiscal(fiscal); setShowChat(true); }}
                onOpenProfile={() => { setSelectedFiscal(fiscal); setShowFiscalProfile(true); }}
                onBan={() => { setSelectedFiscal(fiscal); setShowBanModal(true); }}
                onUnban={() => void unbanUser(fiscal.id)}
              />
            ))
          )}
        </div>
        </>
      )}

      {showFiscalProfile && selectedFiscal && (
        <FiscalProfileModal
          fiscal={selectedFiscal}
          onClose={() => setShowFiscalProfile(false)}
          onOpenChat={() => setShowChat(true)}
          onToggleActive={() => void setFiscalActive(selectedFiscal, !selectedFiscal.ativo)}
          onBan={() => setShowBanModal(true)}
          onUnban={() => void unbanUser(selectedFiscal.id)}
        />
      )}

      {showChat && selectedFiscal && (
        <AdminChatModal
          fiscal={selectedFiscal}
          messages={chat.messages}
          newMessage={chat.newMessage}
          setNewMessage={chat.setNewMessage}
          anexosPendentes={chat.anexosPendentes}
          enviando={chat.enviando}
          chatEndRef={chat.chatEndRef}
          fileInputRef={chat.fileInputRef}
          onSend={chat.sendMessage}
          onFileUpload={chat.handleFileUpload}
          onRemoveAttachment={chat.removerPendente}
          onClose={() => { setShowChat(false); chat.limparPendentes(); }}
        />
      )}

      {showBanModal && selectedFiscal && (
        <AdminBanModal
          fiscal={selectedFiscal}
          onClose={() => setShowBanModal(false)}
          onConfirm={async (motivo, tipo, dias) => {
            const sucesso = await banUser(selectedFiscal, motivo, tipo, dias);
            if (sucesso) setShowBanModal(false);
          }}
        />
      )}

      {mostrarNovaConta && (
        <AdminNovaContaModal
          onClose={() => setMostrarNovaConta(false)}
          onSalvar={(dados: NovaConta) => criarFiscal(dados)}
        />
      )}

      {showLogs && <AdminLogsModal logs={logs} onClose={() => setShowLogs(false)} />}
    </div>
  );
}
