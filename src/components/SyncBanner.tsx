import { useEffect, useState } from 'react';
import { CloudUpload, Loader2, RefreshCw } from 'lucide-react';
import { flushQueue, getQueue, isQueueStorageReduced, subscribeQueue } from '@/lib/offlineQueue';

export function SyncBanner() {
  const [queue, setQueue] = useState(getQueue());
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [message, setMessage] = useState('');
  const count = queue.length;
  const hasFailures = queue.some((item) => Boolean(item.error));

  useEffect(() => {
    const unsubscribe = subscribeQueue((next) => setQueue(next));
    const aoVoltar = () => { setOnline(true); setMessage('Conexão restabelecida. A sincronização será retomada automaticamente.'); };
    const aoDesconectar = () => { setOnline(false); setMessage('Sem conexão. Os registros permanecem salvos neste aparelho.'); };
    window.addEventListener('online', aoVoltar);
    window.addEventListener('offline', aoDesconectar);
    return () => {
      unsubscribe();
      window.removeEventListener('online', aoVoltar);
      window.removeEventListener('offline', aoDesconectar);
    };
  }, []);

  if (count === 0) return null;

  const syncNow = async () => {
    setSyncing(true);
    setMessage('Tentando enviar os registros pendentes...');
    try {
      const resultado = await flushQueue();
      setMessage(resultado.remaining === 0
        ? 'Tudo sincronizado.'
        : resultado.sent > 0
          ? `${resultado.sent} registro${resultado.sent === 1 ? '' : 's'} enviado${resultado.sent === 1 ? '' : 's'}; ${resultado.remaining} ainda pendente${resultado.remaining === 1 ? '' : 's'}.`
          : 'Não foi possível sincronizar agora. Os registros foram mantidos para nova tentativa.');
    } catch {
      setMessage('Falha na sincronização. Os registros continuam salvos e poderão ser reenviados.');
    } finally { setSyncing(false); }
  };

  return (
    <div className="sync-banner" role="status" aria-live="polite">
      <div className="sync-banner-icon">
        {syncing ? <Loader2 className="spin" size={17} /> : <CloudUpload size={17} />}
      </div>
      <div>
        <b>{count} registro{count > 1 ? 's' : ''} pendente{count > 1 ? 's' : ''}</b>
        <span>
          {!online ? 'Sem conexão no momento. Os dados continuam guardados neste aparelho.'
            : hasFailures ? 'A última tentativa falhou; nada foi descartado. Você pode tentar novamente.'
              : 'Sincronização automática quando a conexão estiver disponível.'}
          {isQueueStorageReduced() && ' Armazenamento local reduzido: conecte e envie assim que possível.'}
        </span>
        {message && <span className="sync-banner-feedback">{message}</span>}
      </div>
      <button className="ghost-button small" onClick={() => void syncNow()} disabled={syncing || !online}>
        <RefreshCw className={syncing ? 'spin' : ''} size={13} /> {syncing ? 'Enviando' : 'Tentar agora'}
      </button>
    </div>
  );
}
