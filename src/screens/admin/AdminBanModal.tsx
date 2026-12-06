import { useState } from 'react';
import { AlertTriangle, Ban } from 'lucide-react';
import { useModalFocus } from '@/lib/useModalFocus';
import type { FiscalWithStatus } from './useAdminData';

/** Confirmação do banimento. Local por natureza: só existe enquanto o modal está aberto. */
export function AdminBanModal({ fiscal, onConfirm, onClose }: {
  fiscal: FiscalWithStatus;
  onConfirm: (motivo: string, tipo: 'temporary' | 'permanent', dias: number) => Promise<void>;
  onClose: () => void;
}) {
  const [banReason, setBanReason] = useState('');
  const [banType, setBanType] = useState<'temporary' | 'permanent'>('permanent');
  const [banDuration, setBanDuration] = useState(30);
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(onClose);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="ban-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Banir ${fiscal.nome}`}
        ref={containerRef}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ban-header">
          <AlertTriangle size={24} />
          <h2>Banir Usuário</h2>
        </div>
        <div className="ban-content">
          <p>Você está prestes a banir <strong>{fiscal.nome}</strong></p>
          <div className="ban-options">
            <label>
              <input
                type="radio"
                value="temporary"
                checked={banType === 'temporary'}
                onChange={(event) => setBanType(event.target.value as 'temporary' | 'permanent')}
              />
              Banimento temporário
            </label>
            {banType === 'temporary' && (
              <select
                value={banDuration}
                aria-label="Duração do banimento em dias"
                onChange={(event) => setBanDuration(Number(event.target.value))}
              >
                <option value={1}>1 dia</option>
                <option value={7}>7 dias</option>
                <option value={30}>30 dias</option>
                <option value={90}>90 dias</option>
              </select>
            )}
            <label>
              <input
                type="radio"
                value="permanent"
                checked={banType === 'permanent'}
                onChange={(event) => setBanType(event.target.value as 'temporary' | 'permanent')}
              />
              Banimento permanente
            </label>
          </div>
          <label className="ban-reason">
            Motivo do banimento:
            <textarea
              value={banReason}
              onChange={(event) => setBanReason(event.target.value)}
              placeholder="Descreva o motivo do banimento..."
              rows={3}
            />
          </label>
          <div className="ban-warning">
            <AlertTriangle size={16} />
            <p>
              {banType === 'permanent'
                ? 'Este usuário perderá acesso permanentemente ao sistema.'
                : `Este usuário perderá acesso por ${banDuration} dia(s).`}
            </p>
          </div>
        </div>
        <div className="ban-actions">
          <button onClick={onClose} className="cancel-button">Cancelar</button>
          <button
            onClick={() => void onConfirm(banReason, banType, banDuration)}
            className="ban-button"
          >
            <Ban size={18} /> Confirmar Banimento
          </button>
        </div>
      </div>
    </div>
  );
}
