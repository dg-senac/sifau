import { useCallback, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ADMIN_LOG_COLUMNS } from '@/lib/columns';
import { signOut } from '@/lib/authActions';
import type { FiscalWithStatus } from './useAdminData';

export type AdminLog = {
  id: string;
  admin_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
};

/**
 * Ações administrativas: aprovar/desativar conta, banir, desbanir, ler os
 * logs e encerrar sessão.
 *
 * Cada ação relê os dados (`loadData`) em vez de ajustar o estado local: o
 * painel sempre mostra o que está no banco, inclusive quando outra pessoa
 * administra ao mesmo tempo.
 */
export function useAdminAcoes(loadData: () => Promise<void>, onError: (mensagem: string) => void) {
  const [logs, setLogs] = useState<AdminLog[]>([]);

  const loadLogs = useCallback(async () => {
    const { data, error } = await supabase
      .from('admin_logs')
      .select(ADMIN_LOG_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      onError('Não foi possível carregar os logs administrativos.');
      return;
    }
    setLogs((data ?? []) as AdminLog[]);
  }, [onError]);

  const setFiscalActive = useCallback(async (fiscal: FiscalWithStatus, active: boolean) => {
    onError('');
    const { error } = await supabase.rpc('set_fiscal_active', {
      p_fiscal_id: fiscal.id,
      p_active: active,
    });
    if (error) {
      console.error('Erro ao atualizar o acesso do fiscal:', error);
      onError('Não foi possível atualizar o acesso deste fiscal.');
      return;
    }
    await loadData();
  }, [loadData, onError]);

  const banUser = useCallback(async (
    fiscal: FiscalWithStatus,
    reason: string,
    banType: 'temporary' | 'permanent',
    banDuration: number,
  ): Promise<boolean> => {
    if (reason.trim().length < 5) {
      onError('Informe um motivo com pelo menos cinco caracteres.');
      return false;
    }
    onError('');

    const { data: adminData, error: authError } = await supabase.auth.getUser();
    const adminId = adminData.user?.id;
    if (authError || !adminId) {
      onError('Sua sessão expirou. Entre novamente para continuar.');
      return false;
    }

    const expiresAt = banType === 'temporary'
      ? new Date(Date.now() + banDuration * 24 * 60 * 60 * 1000).toISOString()
      : null;
    const { error: banError } = await supabase.from('banned_users').upsert({
      id: fiscal.id,
      fiscal_id: fiscal.id,
      banned_by: adminId,
      reason: reason.trim(),
      ban_type: banType,
      expires_at: expiresAt,
    }, { onConflict: 'id' });

    if (banError) {
      console.error('Erro ao banir usuário:', banError);
      onError('Não foi possível registrar o banimento. Confira as políticas do Supabase.');
      return false;
    }

    const { error: logError } = await supabase.from('admin_logs').insert({
      admin_id: adminId,
      action: 'BAN_USER',
      target_type: 'fiscal',
      target_id: fiscal.id,
      details: {
        fiscal_name: fiscal.nome,
        ban_type: banType,
        reason: reason.trim(),
        expires_at: expiresAt,
      },
    });

    if (logError) onError('Banimento registrado, mas não foi possível gravar o log administrativo.');
    await loadData();
    return true;
  }, [loadData, onError]);

  const unbanUser = useCallback(async (fiscalId: string) => {
    const { data: adminData, error: authError } = await supabase.auth.getUser();
    const adminId = adminData.user?.id;
    if (authError || !adminId) {
      onError('Sua sessão expirou. Entre novamente para continuar.');
      return;
    }

    const { error } = await supabase.from('banned_users').delete().eq('id', fiscalId);
    if (error) {
      onError('Não foi possível remover o banimento.');
      return;
    }
    await supabase.from('admin_logs').insert({
      admin_id: adminId,
      action: 'UNBAN_USER',
      target_type: 'fiscal',
      target_id: fiscalId,
      details: { reason: 'Remoção manual do banimento' },
    });
    await loadData();
  }, [loadData, onError]);

  const logout = useCallback(async () => {
    const { error } = await signOut();
    if (error) onError('Não foi possível encerrar a sessão.');
  }, [onError]);

  return { logs, loadLogs, setFiscalActive, banUser, unbanUser, logout };
}
