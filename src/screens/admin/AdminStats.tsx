import {
  Activity, Ban, BarChart3, CalendarPlus, CheckCircle, Clock, History, MapPin,
  MessageSquare, UserCheck, Users, UserRound, UserX, XCircle,
} from 'lucide-react';
import type { FiscalWithStatus } from './useAdminData';
import { FiscalAvatar } from '@/components/FiscalAvatar';

/** Cartões de resumo do topo do painel. */
export function AdminStats({ stats }: {
  stats: { total: number; online: number; offline: number; banned: number; total_occurrences: number; resolved_today: number };
}) {
  return (
    <div className="admin-stats">
      <div className="stat-card">
        <span className="stat-icon" aria-hidden="true"><Users size={21} /></span>
        <div><strong>{stats.total}</strong><span>Total de fiscais</span></div>
      </div>
      <div className="stat-card online">
        <span className="stat-icon" aria-hidden="true"><CheckCircle size={21} /></span>
        <div><strong>{stats.online}</strong><span>Online agora</span></div>
      </div>
      <div className="stat-card offline">
        <span className="stat-icon" aria-hidden="true"><XCircle size={21} /></span>
        <div><strong>{stats.offline}</strong><span>Offline</span></div>
      </div>
      <div className="stat-card banned">
        <span className="stat-icon" aria-hidden="true"><Ban size={21} /></span>
        <div><strong>{stats.banned}</strong><span>Banidos</span></div>
      </div>
      <div className="stat-card">
        <span className="stat-icon" aria-hidden="true"><Activity size={21} /></span>
        <div><strong>{stats.total_occurrences}</strong><span>Total de ocorrências</span></div>
      </div>
      <div className="stat-card success">
        <span className="stat-icon" aria-hidden="true"><BarChart3 size={21} /></span>
        <div><strong>{stats.resolved_today}</strong><span>Resolvidas hoje</span></div>
      </div>
    </div>
  );
}

/** Um fiscal na lista: situação, contagens e ações rápidas. */
export function FiscalCard({ fiscal, onToggleActive, onOpenChat, onOpenProfile, onBan, onUnban }: {
  fiscal: FiscalWithStatus;
  onToggleActive: () => void;
  onOpenChat: () => void;
  onOpenProfile: () => void;
  onBan: () => void;
  onUnban: () => void;
}) {
  return (
    <article className={`fiscal-card ${fiscal.is_banned ? 'banned' : ''}`}>
      <div className="fiscal-avatar" aria-hidden="true">
        <FiscalAvatar fiscal={fiscal} className="fiscal-avatar-foto" />
        <span className={`status-indicator ${fiscal.is_online ? 'online' : 'offline'}`} />
      </div>
      <div className="fiscal-info">
        <div className="fiscal-header">
          <h3>{fiscal.nome}</h3>
          <span className={`status-badge ${fiscal.ativo ? 'online' : 'offline'}`}>
            {fiscal.ativo ? 'Ativo' : 'Suspenso'}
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
        <button type="button" className="fiscal-profile-link" onClick={onOpenProfile}>
          <UserRound size={14} aria-hidden="true" /> Ver perfil completo
        </button>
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
          onClick={() => void onToggleActive()}
          className={`action-button ${fiscal.ativo ? 'ban' : 'unban'}`}
          title={fiscal.ativo ? 'Suspender acesso' : 'Reativar acesso'}
          aria-label={fiscal.ativo ? `Suspender acesso de ${fiscal.nome}` : `Reativar acesso de ${fiscal.nome}`}
        >
          {fiscal.ativo ? <UserX size={17} aria-hidden="true" /> : <UserCheck size={17} aria-hidden="true" />}
          <span>{fiscal.ativo ? 'Suspender' : 'Reativar'}</span>
        </button>
        <button
          onClick={onOpenChat}
          className="action-button chat"
          title="Enviar mensagem"
          aria-label={`Enviar mensagem para ${fiscal.nome}`}
        >
          <MessageSquare size={17} aria-hidden="true" />
          <span>Mensagem</span>
        </button>
        {fiscal.is_banned ? (
          <button
            onClick={() => void onUnban()}
            className="action-button unban"
            title="Desbanir"
            aria-label={`Desbanir ${fiscal.nome}`}
          >
            <CheckCircle size={17} aria-hidden="true" />
            <span>Desbanir</span>
          </button>
        ) : (
          <button
            onClick={onBan}
            className="action-button ban"
            title="Banir usuário"
            aria-label={`Banir ${fiscal.nome}`}
          >
            <Ban size={17} aria-hidden="true" />
            <span>Banir</span>
          </button>
        )}
      </div>
    </article>
  );
}
