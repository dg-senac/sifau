import { useId, useMemo, useState } from 'react';
import { Mail, LoaderCircle, Send, X } from 'lucide-react';

export type NovoConvite = {
  nome: string;
  email: string;
  diasValidade: number;
};

/**
 * Convite de um novo fiscal.
 *
 * O formulário tem só nome, e-mail e validade — **não tem senha**. A pessoa
 * define a senha no primeiro acesso, no próprio aparelho dela. Isso resolve
 * dois problemas de uma vez: o administrador não precisa inventar senha nem
 * transmiti-la por WhatsApp, e não existe senha conhecida por duas pessoas.
 */
export function AdminConviteModal({ onClose, onSalvar }: {
  onClose: () => void;
  onSalvar: (dados: NovoConvite) => Promise<boolean>;
}) {
  const id = useId();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [dias, setDias] = useState(7);
  const [enviando, setEnviando] = useState(false);

  const problemas = useMemo(() => {
    const lista: string[] = [];
    if (nome.trim().length < 3) lista.push('nome com pelo menos 3 letras');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) lista.push('e-mail válido');
    return lista;
  }, [nome, email]);

  const enviar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (problemas.length > 0 || enviando) return;
    setEnviando(true);
    const sucesso = await onSalvar({
      nome: nome.trim(),
      email: email.trim().toLowerCase(),
      diasValidade: dias,
    });
    setEnviando(false);
    if (sucesso) onClose();
  };

  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="ban-modal admin-nova-conta"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ban-header nova-conta-header">
          <Mail size={22} aria-hidden="true" />
          <div>
            <h2 id={`${id}-titulo`}>Convidar fiscal</h2>
            <p className="muted">
              A pessoa entra em “Primeiro acesso”, confirma este e-mail e escolhe a própria senha.
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={enviar} className="admin-nova-conta-form">
          <label htmlFor={`${id}-nome`}>Nome completo</label>
          <input
            id={`${id}-nome`}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Maria Souza"
            autoComplete="off"
            required
          />

          <label htmlFor={`${id}-email`}>E-mail institucional</label>
          <input
            id={`${id}-email`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@prefeitura.gov.br"
            autoComplete="off"
            required
          />

          <label htmlFor={`${id}-dias`}>Validade do convite</label>
          <select
            id={`${id}-dias`}
            value={dias}
            onChange={(e) => setDias(Number(e.target.value))}
          >
            <option value={3}>3 dias</option>
            <option value={7}>7 dias</option>
            <option value={15}>15 dias</option>
            <option value={30}>30 dias</option>
          </select>

          <p className="aviso-privacidade">
            <Mail size={15} aria-hidden="true" />
            O convite é de uso único e fica listado no painel até ser usado ou revogado. Nada é
            enviado por e-mail: combine com a pessoa por um canal que você já usa.
          </p>

          {problemas.length > 0 && (nome || email) && (
            <p className="form-message" role="status">Falta: {problemas.join(', ')}.</p>
          )}

          <div className="ban-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={problemas.length > 0 || enviando}>
              {enviando ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}
              {enviando ? 'Abrindo...' : 'Abrir convite'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
