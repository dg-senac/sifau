import { useCallback, useEffect, useState } from 'react';
import { Clock, Mail, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export type ConviteAberto = {
  id: string;
  email: string;
  nome: string;
  criado_em: string;
  expira_em: string;
};

/**
 * Convites abertos: quem foi autorizado e ainda não criou a conta.
 *
 * Sem esta lista, o painel só mostraria quem já entrou — e o administrador
 * ficaria sem saber se o convite foi enviado, se expirou ou se a pessoa ainda
 * não abriu o app.
 */
export function AdminConvites({ onRevogar }: { onRevogar: (id: string) => Promise<void> }) {
  const [convites, setConvites] = useState<ConviteAberto[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    const { data, error } = await supabase
      .from('convites')
      .select('id, email, nome, criado_em, expira_em')
      .is('resgatado_em', null)
      .is('revogado_em', null)
      .order('criado_em', { ascending: false });
    if (error) {
      setErro('Não foi possível carregar os convites.');
      setConvites([]);
    } else {
      setConvites((data ?? []) as ConviteAberto[]);
    }
    setCarregando(false);
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const revogar = async (id: string) => {
    await onRevogar(id);
    await carregar();
  };

  const agora = Date.now();
  const vencidos = convites.filter((c) => new Date(c.expira_em).getTime() <= agora).length;

  return (
    <section className="admin-convites">
      <div className="admin-convites-cabecalho">
        <div>
          <h3><Mail size={16} aria-hidden="true" /> Convites abertos</h3>
          <p className="muted">
            {convites.length === 0
              ? 'Nenhum convite pendente.'
              : `${convites.length} convite(s) aguardando o primeiro acesso${vencidos ? `, ${vencidos} já vencido(s)` : ''}.`}
          </p>
        </div>
        <button className="icon-button" onClick={() => void carregar()} aria-label="Atualizar convites">
          <RefreshCw className={carregando ? 'spin' : ''} size={17} />
        </button>
      </div>

      {erro && <p className="form-message" role="alert">{erro}</p>}

      {convites.length > 0 && (
        <ul className="admin-convites-lista">
          {convites.map((convite) => {
            const expirado = new Date(convite.expira_em).getTime() <= agora;
            return (
              <li key={convite.id} className={expirado ? 'vencido' : ''}>
                <div className="convite-info">
                  <strong>{convite.nome}</strong>
                  <span>{convite.email}</span>
                </div>
                <span className="convite-prazo">
                  <Clock size={13} aria-hidden="true" />
                  {expirado ? 'vencido' : `expira ${new Date(convite.expira_em).toLocaleDateString('pt-BR')}`}
                </span>
                <button
                  className="action-button ban"
                  onClick={() => void revogar(convite.id)}
                  title="Revogar convite"
                  aria-label={`Revogar convite de ${convite.nome}`}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
