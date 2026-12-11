import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, Loader2, MessageSquare, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Fiscal } from '@/lib/types';
import { EmptyState, PageTitle } from '@/components/ui';

type Feedback = {
  id: string;
  tipo: 'sugestao' | 'reclamacao' | 'elogio' | 'outro';
  assunto: string;
  mensagem: string;
  resposta: string | null;
  respondido_em: string | null;
  criado_em: string;
};

const TIPOS: { id: Feedback['tipo']; label: string; icon: typeof MessageSquare }[] = [
  { id: 'sugestao', label: 'Sugestão', icon: MessageSquare },
  { id: 'reclamacao', label: 'Reclamação', icon: Bell },
  { id: 'elogio', label: 'Elogio', icon: CheckCircle2 },
  { id: 'outro', label: 'Outro', icon: MessageSquare },
];

export function FeedbackScreen({ fiscal }: { fiscal: Fiscal | null }) {
  const [items, setItems] = useState<Feedback[]>([]);
  const [draft, setDraft] = useState({ tipo: 'sugestao', assunto: '', mensagem: '' });
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const fiscalId = fiscal?.id;

  const load = useCallback(async () => {
    if (!fiscalId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('feedbacks')
      .select('*')
      .eq('fiscal_id', fiscalId)
      .order('criado_em', { ascending: false })
      .limit(50);
    if (loadError) {
      setError('Não foi possível carregar seus feedbacks.');
      setLoading(false);
      return;
    }
    setItems(data ?? []);
    setLoading(false);
  }, [fiscalId]);

  useEffect(() => {
    void load();
    if (!fiscalId) return;
    const channel = supabase
      .channel(`feedbacks-${fiscalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feedbacks', filter: `fiscal_id=eq.${fiscalId}` }, () => void load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fiscalId, load]);

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!fiscalId || !draft.assunto.trim() || !draft.mensagem.trim() || sending) return;
    setSending(true);
    setError('');
    const { error: sendError } = await supabase.from('feedbacks').insert({
      fiscal_id: fiscalId,
      tipo: draft.tipo,
      assunto: draft.assunto.trim(),
      mensagem: draft.mensagem.trim(),
    });
    setSending(false);
    if (sendError) {
      console.error('Erro ao enviar feedback:', sendError);
      setError('Não foi possível enviar seu feedback. Tente novamente.');
      return;
    }
    setDraft({ tipo: 'sugestao', assunto: '', mensagem: '' });
    setSaved(true);
    setTimeout(() => setSaved(false), 4000);
    await load();
  };

  return (
    <>
      <PageTitle eyebrow="Ouvidoria" title="Enviar feedback" />
      <div className="feedback-page">
        <section className="feedback-form-card">
          <h2>Nos conte o que achou</h2>
          <p className="muted">
            Sua sugestão, reclamação ou elogio chega diretamente para a administração.
          </p>
          <form onSubmit={enviar}>
            <label>
              Tipo
              <select value={draft.tipo} onChange={(e) => setDraft({ ...draft, tipo: e.target.value as any })}>
                {TIPOS.map((tipo) => (
                  <option key={tipo.id} value={tipo.id}>{tipo.label}</option>
                ))}
              </select>
            </label>
            <label>
              Assunto
              <input
                required
                value={draft.assunto}
                onChange={(e) => setDraft({ ...draft, assunto: e.target.value })}
                placeholder="Ex: O mapa não carrega no celular"
                maxLength={200}
              />
            </label>
            <label>
              Mensagem
              <textarea
                required
                value={draft.mensagem}
                onChange={(e) => setDraft({ ...draft, mensagem: e.target.value })}
                placeholder="Descreva com detalhes o que você gostaria de comunicar…"
                maxLength={4000}
                rows={5}
              />
            </label>
            {error && <div className="form-message" role="alert"><AlertCircle size={16} /> {error}</div>}
            <button className="primary-button full" type="submit" disabled={sending || !draft.assunto.trim() || !draft.mensagem.trim()}>
              {sending ? <Loader2 className="spin" size={16} /> : <Send size={16} />}
              Enviar feedback
            </button>
          </form>
          {saved && <div className="info-message"><CheckCircle2 size={15} /> Feedback enviado com sucesso. A administração vai responder aqui.</div>}
        </section>

        <section className="feedback-list-card">
          <h2>Seus feedbacks</h2>
          {loading ? (
            <div className="skeleton-list">Carregando…</div>
          ) : items.length === 0 ? (
            <EmptyState icon={<MessageSquare size={27} />} title="Sem feedbacks" message="Envie o primeiro feedback acima." />
          ) : (
            <div className="feedback-list">
              {items.map((item) => (
                <article key={item.id} className={`feedback-item ${item.resposta ? 'respondido' : 'pendente'}`}>
                  <div className="feedback-header">
                    <span className={`feedback-tipo ${item.tipo}`}>{item.tipo}</span>
                    <time>{new Date(item.criado_em).toLocaleString('pt-BR')}</time>
                  </div>
                  <div className="feedback-conteudo">
                    <b>{item.assunto}</b>
                    <p>{item.mensagem}</p>
                  </div>
                  {item.resposta && (
                    <div className="feedback-resposta">
                      <b>Resposta da administração:</b>
                      <p>{item.resposta}</p>
                      {item.respondido_em && <small>Respondido em {new Date(item.respondido_em).toLocaleString('pt-BR')}</small>}
                    </div>
                  )}
                  {!item.resposta && <span className="feedback-status-pendente">Aguardando resposta</span>}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
