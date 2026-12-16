import { useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, ClipboardCheck, Info, Trash2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { NOTIFICATION_COLUMNS } from '@/lib/columns';
import { Fiscal, Notificacao, Screen } from '@/lib/types';
import { PageTitle, EmptyState, SkeletonList } from '@/components/ui';

const ICONS: Record<Notificacao['tipo'], typeof Bell> = {
  atribuicao: ClipboardCheck,
  sla: TriangleAlert,
  status: Info,
  info: Bell,
};

export function NotificationsScreen({ fiscal, onNavigate }: { fiscal: Fiscal | null; onNavigate?: (screen: Screen) => void }) {
  const [items, setItems] = useState<Notificacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyIds, setBusyIds] = useState<string[]>([]);

  const load = async () => {
    if (!fiscal) { setItems([]); setLoading(false); return; }
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('notificacoes').select(NOTIFICATION_COLUMNS).eq('fiscal_id', fiscal.id)
      .order('created_at', { ascending: false }).limit(80);
    if (loadError) setError('Não foi possível carregar as notificações.');
    else { setItems(data ?? []); setError(''); }
    setLoading(false);
  };

  useEffect(() => {
    void load();
    if (!fiscal) return;
    const channel = supabase.channel(`notificacoes-${fiscal.id}`).on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notificacoes', filter: `fiscal_id=eq.${fiscal.id}` },
      () => { void load(); },
    ).subscribe();
    return () => { void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiscal?.id]);

  const markRead = async (item: Notificacao) => {
    if (item.lida || busyIds.includes(item.id) || !fiscal) return;
    setBusyIds((ids) => [...ids, item.id]);
    const readAt = new Date().toISOString();
    if (item.admin_message_id) {
      const { error: messageError } = await supabase.from('admin_messages')
        .update({ read_at: readAt }).eq('id', item.admin_message_id).eq('fiscal_id', fiscal.id);
      if (messageError) {
        setError('Não foi possível registrar a leitura da mensagem. Tente novamente.');
        setBusyIds((ids) => ids.filter((id) => id !== item.id));
        return;
      }
    }
    const { error: notificationError } = await supabase.from('notificacoes')
      .update({ lida: true }).eq('id', item.id).eq('fiscal_id', fiscal.id);
    if (notificationError) setError('Não foi possível marcar a notificação como lida.');
    else setItems((prev) => prev.map((current) => current.id === item.id ? { ...current, lida: true } : current));
    setBusyIds((ids) => ids.filter((id) => id !== item.id));
  };

  const markAllRead = async () => {
    if (!fiscal) return;
    const unread = items.filter((item) => !item.lida);
    if (!unread.length) return;
    setBusyIds(unread.map((item) => item.id));
    const { error: messageError } = await supabase.from('admin_messages')
      .update({ read_at: new Date().toISOString() })
      .eq('fiscal_id', fiscal.id).eq('sender_type', 'admin').is('read_at', null);
    if (messageError) {
      setError('Não foi possível registrar a leitura das mensagens. Tente novamente.');
      setBusyIds([]);
      return;
    }
    const { error: notificationError } = await supabase.from('notificacoes')
      .update({ lida: true }).eq('fiscal_id', fiscal.id).eq('lida', false);
    if (notificationError) setError('Não foi possível marcar todas as notificações como lidas.');
    else {
      setItems((prev) => prev.map((item) => ({ ...item, lida: true })));
      setError('');
    }
    setBusyIds([]);
  };

  const deleteNotification = async (item: Notificacao) => {
    if (!fiscal || busyIds.includes(item.id)) return;
    setBusyIds((ids) => [...ids, item.id]);
    const { error: deleteError } = await supabase.from('notificacoes')
      .delete().eq('id', item.id).eq('fiscal_id', fiscal.id);
    if (deleteError) setError('Não foi possível excluir esta notificação.');
    else setItems((prev) => prev.filter((current) => current.id !== item.id));
    setBusyIds((ids) => ids.filter((id) => id !== item.id));
  };

  const unreadCount = items.filter((item) => !item.lida).length;

  return (
    <>
      <PageTitle eyebrow="Central de avisos" title="Notificações" action={unreadCount > 0 ? (
        <button className="ghost-button small" onClick={() => void markAllRead()}>
          <CheckCheck size={14} /> Marcar tudo
        </button>
      ) : undefined} />
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <SkeletonList linhas={3} label="Carregando notificações" /> : items.length === 0 ? (
        <EmptyState icon={<Bell size={27} />} title="Nenhuma notificação" message="Avisos de atribuição, prazo e status aparecerão aqui." />
      ) : (
        <div className="notification-list">
          {items.map((item) => {
            const Icon = ICONS[item.tipo] ?? Bell;
            const busy = busyIds.includes(item.id);
            return (
              <article key={item.id} className={`notification-card ${item.lida ? '' : 'unread'}`}>
                <div className={`notification-icon ${item.tipo}`}><Icon size={17} /></div>
                <button type="button" className="notification-card-content" onClick={() => {
                  if (item.titulo === 'Nova mensagem da administração') {
                    void markRead(item);
                    onNavigate?.('messages');
                  }
                }}>
                  <b>{item.titulo}</b>
                  <span>{item.mensagem}</span>
                  <small>{new Date(item.created_at).toLocaleString('pt-BR')}</small>
                </button>
                <div className="notification-actions">
                  {!item.lida && <button type="button" className="notification-action" disabled={busy} onClick={() => void markRead(item)} aria-label="Marcar como lida" title="Marcar como lida"><Check size={17} /></button>}
                  <button type="button" className="notification-action delete" disabled={busy} onClick={() => void deleteNotification(item)} aria-label="Excluir notificação" title="Excluir notificação"><Trash2 size={16} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
