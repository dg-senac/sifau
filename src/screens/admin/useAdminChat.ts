import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ADMIN_MESSAGE_COLUMNS } from '@/lib/columns';
import { fileUtils } from '@/lib/fileUtils';
import {
  descartarAnexosDeMensagem, enviarAnexosDeMensagem,
  prepararAnexosDeMensagem, type AnexoDeMensagem,
} from '@/lib/mensagens';

export type AdminMessage = {
  id: string;
  admin_id: string;
  fiscal_id: string;
  sender_type: 'admin' | 'fiscal';
  message: string;
  attachments: string[];
  read_at: string | null;
  created_at: string;
};

export type AnexoPendente = { arquivo: File; preview: string };

/**
 * Conversa da administração com um fiscal.
 *
 * Junta o que antes estava espalhado na tela: carga da conversa, marcação de
 * leitura, assinatura em tempo real, anexos pendentes e envio. A regra de
 * anexo continua a mesma — se o arquivo não subir, a mensagem NÃO é enviada
 * (mensagem anunciando anexo inexistente é pior que mensagem nenhuma).
 */
export function useAdminChat(fiscalId: string | undefined, onError: (mensagem: string) => void) {
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [anexosPendentes, setAnexosPendentes] = useState<AnexoPendente[]>([]);
  const [enviando, setEnviando] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadMessages = useCallback(async (id: string) => {
    const { data, error } = await supabase
      .from('admin_messages')
      .select(ADMIN_MESSAGE_COLUMNS)
      .eq('fiscal_id', id)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) {
      onError('Não foi possível carregar a conversa.');
      return;
    }

    const conversation = (data ?? []) as AdminMessage[];
    const unreadIds = conversation
      .filter((message) => message.sender_type === 'fiscal' && !message.read_at)
      .map((message) => message.id);
    if (unreadIds.length > 0) {
      const readAt = new Date().toISOString();
      const { error: readError } = await supabase
        .from('admin_messages')
        .update({ read_at: readAt })
        .in('id', unreadIds);
      if (!readError) {
        conversation.forEach((message) => {
          if (unreadIds.includes(message.id)) message.read_at = readAt;
        });
      }
    }
    setMessages(conversation);
  }, [onError]);

  useEffect(() => {
    if (!fiscalId) {
      setMessages([]);
      return;
    }

    void loadMessages(fiscalId);
    const channel = supabase
      .channel(`admin-messages-${fiscalId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'admin_messages', filter: `fiscal_id=eq.${fiscalId}`,
      }, () => { void loadMessages(fiscalId); })
      .subscribe();
    const refreshId = window.setInterval(() => { void loadMessages(fiscalId); }, 30000);
    return () => {
      window.clearInterval(refreshId);
      void supabase.removeChannel(channel);
    };
  }, [fiscalId, loadMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const removerPendente = useCallback((indice: number) => {
    setAnexosPendentes((atuais) => {
      const item = atuais[indice];
      if (item?.preview) URL.revokeObjectURL(item.preview);
      return atuais.filter((_, idx) => idx !== indice);
    });
  }, []);

  const limparPendentes = useCallback(() => {
    setAnexosPendentes((atuais) => {
      atuais.forEach((item) => { if (item.preview) URL.revokeObjectURL(item.preview); });
      return [];
    });
  }, []);

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (arquivos.length === 0) return;

    const recusados: string[] = [];
    const aceitos: AnexoPendente[] = [];

    for (const arquivo of arquivos) {
      if (!fileUtils.validateFileSize(arquivo)) {
        recusados.push(`${arquivo.name} (acima de ${fileUtils.LIMITE_MB} MB)`);
        continue;
      }
      if (!fileUtils.validateFileType(arquivo)) {
        recusados.push(`${arquivo.name} (tipo não aceito)`);
        continue;
      }
      aceitos.push({
        arquivo,
        preview: arquivo.type.startsWith('image/') ? URL.createObjectURL(arquivo) : '',
      });
    }

    if (recusados.length > 0) {
      onError(`Não dá para anexar: ${recusados.join('; ')}. Use imagem, PDF ou Word de até ${fileUtils.LIMITE_MB} MB.`);
    } else {
      onError('');
    }

    setAnexosPendentes((atuais) => [...atuais, ...aceitos]);
  }, [onError]);

  const sendMessage = useCallback(async () => {
    if (!fiscalId || enviando) return;
    if (!newMessage.trim() && anexosPendentes.length === 0) return;
    onError('');

    const { data: adminData, error: authError } = await supabase.auth.getUser();
    const adminId = adminData.user?.id;
    if (authError || !adminId) {
      onError('Sua sessão expirou. Entre novamente para enviar mensagens.');
      return;
    }

    setEnviando(true);

    // Os anexos sobem pela pasta de quem envia (o administrador). Se algum
    // falhar, a mensagem NÃO é enviada.
    let anexos: AnexoDeMensagem[] = [];
    try {
      anexos = await prepararAnexosDeMensagem({
        remetenteId: adminId,
        arquivos: anexosPendentes.map((item) => item.arquivo),
      });
      await enviarAnexosDeMensagem(anexos);
    } catch (error) {
      console.error('Erro ao enviar anexos da mensagem:', error);
      onError(
        error instanceof Error
          ? `Nenhuma mensagem foi enviada. ${error.message}`
          : 'Não foi possível enviar os anexos. Nenhuma mensagem foi enviada.',
      );
      setEnviando(false);
      return;
    }

    const { error } = await supabase.from('admin_messages').insert({
      admin_id: adminId,
      fiscal_id: fiscalId,
      sender_type: 'admin',
      message: newMessage.trim(),
      attachments: anexos.map((anexo) => anexo.path),
    });

    if (error) {
      console.error('Erro ao enviar mensagem:', error);
      // A mensagem não existe; o arquivo que já subiu não pode ficar pagando
      // cota sozinho no bucket.
      await descartarAnexosDeMensagem(anexos);
      onError('Não foi possível enviar a mensagem. Tente novamente.');
    } else {
      limparPendentes();
      setNewMessage('');
      await loadMessages(fiscalId);
    }

    setEnviando(false);
  }, [anexosPendentes, enviando, fiscalId, limparPendentes, loadMessages, newMessage, onError]);

  return {
    messages, newMessage, setNewMessage, anexosPendentes, enviando,
    chatEndRef, fileInputRef,
    sendMessage, handleFileUpload, removerPendente, limparPendentes,
  };
}
