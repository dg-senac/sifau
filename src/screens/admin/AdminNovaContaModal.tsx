import { useId, useMemo, useState } from 'react';
import { Check, Eye, EyeOff, LoaderCircle, ShieldCheck, UserPlus, X } from 'lucide-react';

const TAMANHO_MINIMO_DA_SENHA = 12;

export type NovaConta = {
  nome: string;
  email: string;
  senha: string;
  telefone: string;
  bairro: string;
  especialidade: string;
};

/**
 * Criação de conta pelo administrador.
 *
 * Não existe mais cadastro público: quem entra no sistema é criado aqui, já
 * ativo. O formulário existe para o admin não precisar de SQL nem de senha
 * temporária por e-mail — ele digita a senha inicial e entrega à pessoa, que
 * troca no primeiro acesso.
 *
 * A validação é local e espelha a do banco (`admin_create_fiscal`): o servidor
 * continua sendo a autoridade, mas o admin não deve descobrir um erro de
 * formato só depois de enviar.
 */
export function AdminNovaContaModal({ onClose, onSalvar }: {
  onClose: () => void;
  onSalvar: (dados: NovaConta) => Promise<boolean>;
}) {
  const id = useId();
  const [dados, setDados] = useState<NovaConta>({
    nome: '', email: '', senha: '', telefone: '', bairro: '', especialidade: '',
  });
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const problemas = useMemo(() => {
    const lista: string[] = [];
    if (dados.nome.trim().length < 3) lista.push('nome com pelo menos 3 letras');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(dados.email.trim())) lista.push('e-mail válido');
    if (dados.senha.length < TAMANHO_MINIMO_DA_SENHA) {
      lista.push(`senha com pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres`);
    }
    return lista;
  }, [dados]);

  const requisitos = [
    { texto: 'Pelo menos 12 caracteres', ok: dados.senha.length >= TAMANHO_MINIMO_DA_SENHA },
    { texto: 'Uma letra', ok: /[a-zA-Z]/.test(dados.senha) },
    { texto: 'Um número', ok: /\d/.test(dados.senha) },
  ];

  const enviar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (problemas.length > 0 || enviando) return;
    setEnviando(true);
    const sucesso = await onSalvar({
      ...dados,
      nome: dados.nome.trim(),
      email: dados.email.trim().toLowerCase(),
      telefone: dados.telefone.trim(),
      bairro: dados.bairro.trim(),
      especialidade: dados.especialidade.trim(),
    });
    setEnviando(false);
    if (sucesso) onClose();
  };

  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="modal-content admin-nova-conta"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ban-header nova-conta-header">
          <UserPlus size={22} aria-hidden="true" />
          <div>
            <h2 id={`${id}-titulo`}>Nova conta</h2>
            <p className="muted">
              A pessoa entra direto no sistema, já ativa. Entregue o e-mail e a senha para ela.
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
            value={dados.nome}
            onChange={(e) => setDados({ ...dados, nome: e.target.value })}
            placeholder="Ex.: Maria Souza"
            autoComplete="off"
            required
          />

          <label htmlFor={`${id}-email`}>E-mail de acesso</label>
          <input
            id={`${id}-email`}
            type="email"
            value={dados.email}
            onChange={(e) => setDados({ ...dados, email: e.target.value })}
            placeholder="nome@dominio.com"
            autoComplete="off"
            required
          />

          <label htmlFor={`${id}-senha`}>Senha inicial</label>
          <div className="campo-com-botao">
            <input
              id={`${id}-senha`}
              type={mostrarSenha ? 'text' : 'password'}
              value={dados.senha}
              onChange={(e) => setDados({ ...dados, senha: e.target.value })}
              placeholder="mínimo de 12 caracteres"
              autoComplete="new-password"
              required
              aria-describedby={`${id}-requisitos`}
            />
            <button
              type="button"
              className="icon-button"
              onClick={() => setMostrarSenha((v) => !v)}
              aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
              aria-pressed={mostrarSenha}
            >
              {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <ul id={`${id}-requisitos`} className="requisitos-senha">
            {requisitos.map((requisito) => (
              <li key={requisito.texto} className={requisito.ok ? 'ok' : ''}>
                <Check size={13} aria-hidden="true" /> {requisito.texto}
              </li>
            ))}
          </ul>

          <div className="duas-colunas">
            <div>
              <label htmlFor={`${id}-telefone`}>Telefone</label>
              <input
                id={`${id}-telefone`}
                value={dados.telefone}
                onChange={(e) => setDados({ ...dados, telefone: e.target.value })}
                placeholder="(81) 90000-0000"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor={`${id}-bairro`}>Bairro de atuação</label>
              <input
                id={`${id}-bairro`}
                value={dados.bairro}
                onChange={(e) => setDados({ ...dados, bairro: e.target.value })}
                placeholder="Ex.: Boa Viagem"
                autoComplete="off"
              />
            </div>
          </div>

          <label htmlFor={`${id}-especialidade`}>Especialidade</label>
          <input
            id={`${id}-especialidade`}
            value={dados.especialidade}
            onChange={(e) => setDados({ ...dados, especialidade: e.target.value })}
            placeholder="Ex.: Posturas, obras, meio ambiente"
            autoComplete="off"
          />

          <p className="aviso-privacidade">
            <ShieldCheck size={15} aria-hidden="true" />
            A senha é gravada pelo banco com hash; ninguém — nem você — consegue lê-la depois.
            Guarde-a apenas o tempo de entregar à pessoa.
          </p>

          {problemas.length > 0 && dados.nome + dados.email + dados.senha !== '' && (
            <p className="form-message" role="status">
              Falta: {problemas.join(', ')}.
            </p>
          )}

          <div className="ban-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={problemas.length > 0 || enviando}>
              {enviando ? <LoaderCircle className="spin" size={17} /> : <UserPlus size={17} />}
              {enviando ? 'Criando...' : 'Criar conta ativa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
