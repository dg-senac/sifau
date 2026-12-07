import {
  Activity, Ban, BarChart3, CalendarPlus, CheckCircle, Clock, History, MapPin,
  MessageSquare, UserCheck, Users, UserX, XCircle,
} from 'lucide-react';
import type { FiscalWithStatus } from './useAdminData';

/** Cartões de resumo do topo do painel. */
export function AdminStats({ stats }: {
  stats: { total: number; online: number; offline: number; banned: number; total_occurrences: number; resolved_today: number };
}) {
  return (
    <div className="admin-stats">
      <div className="stat-card">
        <Users size={24} />
        <div><strong>{stats.total}</strong><span>Total Fiscais</span></div>
      </div>
      <div className="stat-card online">
        <CheckCircle size={24} />
        <div><strong>{stats.online}</strong><span>Online Agora</span></div>
      </div>
      <div className="stat-card offline">
        <XCircle size={24} />
        <div><strong>{stats.offline}</strong><span>Offline</span></div>
      </div>
      <div className="stat-card banned">
        <Ban size={24} />
        <div><strong>{stats.banned}</strong><span>Banidos</span></div>
      </div>
      <div className="stat-card">
        <Activity size={24} />
        <div><strong>{stats.total_occurrences}</strong><span>Total Ocorrências</span></div>
      </div>
      <div className="stat-card success">
        <BarChart3 size={24} />
        <div><strong>{stats.resolved_today}</strong><span>Resolvidas Hoje</span></div>
      </div>
    </div>
  );
}

/** Um fiscal na lista: situação, contagens e ações rápidas. */
export function FiscalCard({ fiscal, selected, onSelect, onToggleActive, onOpenChat, onBan, onUnban }: {
  fiscal: FiscalWithStatus;
  selected: boolean;
  onSelect: () => void;
  onToggleActive: () => void;
  onOpenChat: () => void;
  onBan: () => void;
  onUnban: () => void;
}) {
  return (
    <div
      className={`fiscal-card ${selected ? 'selected' : ''} ${fiscal.is_banned ? 'banned' : ''}`}
      onClick={onSelect}
    >
      <div className="fiscal-avatar">
        {fiscal.nome.charAt(0)}
        <span className={`status-indicator ${fiscal.is_online ? 'online' : 'offline'}`} />
      </div>
      <div className="fiscal-info">
        <div className="fiscal-header">
          <h3>{fiscal.nome}</h3>
          <span className={`status-badge ${fiscal.ativo ? 'online' : fiscal.situacao === 'pendente' ? 'pendente' : 'offline'}`}>
            {fiscal.ativo ? 'Ativo' : fiscal.situacao === 'pendente' ? 'Aguardando liberação' : 'Suspenso'}
          </span>
          {fiscal.is_banned && <Ban size={16} className="ban-icon" />}
        </div>
        <p className="fiscal-email">{fiscal.email}</p>
        <div className="fiscal-details">
          <span className="fiscal-bairro">{fiscal.bairro}</span>
          {fiscal.especialidade && <span className="fiscal-especialidade">{fiscal.especialidade}</span>}
        </div>
        <div className="fiscal-stats">
          <span><Activity size={14} /> {fiscal.occurrence_count} ocorrências</span>
          <span><CheckCircle size={14} /> {fiscal.resolved_count} resolvidas</span>
        </div>
        <div className="fiscal-datas">
          <span title="Data em que a conta foi criada no sistema">
            <CalendarPlus size={13} aria-hidden="true" />
            criado em {fiscal.created_at ? new Date(fiscal.created_at).toLocaleDateString('pt-BR') : '—'}
          </span>
          <span title="Último registro feito pelo fiscal em qualquer módulo">
            <History size={13} aria-hidden="true" />
            {fiscal.ultimo_registro
              ? `último registro em ${new Date(fiscal.ultimo_registro).toLocaleDateString('pt-BR')}`
              : 'nenhum registro ainda'}
          </span>
        </div>
      </div>
      <div className="fiscal-status">
        <div className={`status-badge ${fiscal.is_online ? 'online' : 'offline'}`}>
          {fiscal.is_online ? <CheckCircle size={14} /> : <XCircle size={14} />}
          {fiscal.is_online ? 'Online' : 'Offline'}
        </div>
        {fiscal.current_location && (
          <div className="location-badge"><MapPin size={14} /> Localização disponível</div>
        )}
        {fiscal.battery_level !== null && (
          <div className="battery-badge">Bateria: {fiscal.battery_level}%</div>
        )}
        <div className="last-seen">
          <Clock size={12} />
          {new Date(fiscal.last_seen).toLocaleString('pt-BR')}
        </div>
      </div>
      <div className="fiscal-actions">
        <button
          onClick={(event) => { event.stopPropagation(); void onToggleActive(); }}
          className={`action-button ${fiscal.ativo ? 'ban' : 'unban'}`}
          title={fiscal.ativo ? 'Suspender acesso' : fiscal.situacao === 'pendente' ? 'Liberar acesso' : 'Reativar acesso'}
          aria-label={fiscal.ativo ? `Suspender acesso de ${fiscal.nome}` : `Liberar acesso de ${fiscal.nome}`}
        >
          {fiscal.ativo ? <UserX size={18} /> : <UserCheck size={18} />}
        </button>
        <button
          onClick={(event) => { event.stopPropagation(); onOpenChat(); }}
          className="action-button chat"
          title="Enviar mensagem"
          aria-label={`Enviar mensagem para ${fiscal.nome}`}
        >
          <MessageSquare size={18} />
        </button>
        {fiscal.is_banned ? (
          <button
            onClick={(event) => { event.stopPropagation(); void onUnban(); }}
            className="action-button unban"
            title="Desbanir"
            aria-label={`Desbanir ${fiscal.nome}`}
          >
            <CheckCircle size={18} />
          </button>
        ) : (
          <button
            onClick={(event) => { event.stopPropagation(); onBan(); }}
            className="action-button ban"
            title="Banir usuário"
            aria-label={`Banir ${fiscal.nome}`}
          >
            <Ban size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
