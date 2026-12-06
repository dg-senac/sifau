import { FileText, X } from 'lucide-react';
import { EmptyState } from '@/components/ui';
import { useModalFocus } from '@/lib/useModalFocus';
import type { AdminLog } from './useAdminAcoes';

/** Trilha de ações administrativas. */
export function AdminLogsModal({ logs, onClose }: { logs: AdminLog[]; onClose: () => void }) {
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(onClose);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="logs-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Logs de atividades administrativas"
        ref={containerRef}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="logs-header">
          <FileText size={24} />
          <h2>Logs de Atividades</h2>
          <button onClick={onClose} className="icon-button" aria-label="Fechar registros">
            <X size={20} />
          </button>
        </div>
        <div className="logs-content">
          {logs.length === 0 ? (
            <EmptyState
              icon={<FileText size={32} />}
              title="Nenhuma atividade registrada"
              message="As ações administrativas aparecerão aqui."
            />
          ) : (
            logs.map((log) => (
              <div key={log.id} className="log-entry">
                <div className="log-header">
                  <span className="log-action">{log.action}</span>
                  <span className="log-time">{new Date(log.created_at).toLocaleString('pt-BR')}</span>
                </div>
                <div className="log-details">
                  <span className="log-target">{log.target_type}: {log.target_id}</span>
                  {log.ip_address && <span className="log-ip">IP: {log.ip_address}</span>}
                </div>
                {log.details && <pre className="log-json">{JSON.stringify(log.details, null, 2)}</pre>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
