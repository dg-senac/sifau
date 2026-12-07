import { FormEvent, useMemo, useState } from 'react';
import { AlertTriangle, Check, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TAMANHO_MINIMO_DA_SENHA } from '@/lib/recuperacaoDeSenha';

/**
 * Primeiro acesso: a pessoa transforma o convite do administrador em conta.
 *
 * O convite é só um e-mail autorizado — a senha nasce aqui, escolhida pela
 * própria pessoa, e nunca passa pela mão de ninguém. A conta já sai ativa:
 * quem tem convite tem permissão, e a autorização acontece quando o
 * administrador convida, não quando a pessoa se cadastra.
 *
 * A validação local serve para não gastar uma ida ao servidor com erro óbvio;
 * a autoridade continua sendo o `resgatar_convite()` no banco, que consome o
 * convite de forma atômica.
 */
export function ConviteScreen({ onVoltar }: { onVoltar: () => void }) {
  const [form, setForm] = useState({
    email: '', senha: '', confirmar: '', telefone: '', bairro: '', especialidade: '',
  });
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState(false);

  const problemas = useMemo(() => {
    const lista: string[] = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) lista.push('e-mail do convite');
    if (form.senha.length < TAMANHO_MINIMO_DA_SENHA) lista.push(`senha com ${TAMANHO_MINIMO_DA_SENHA}+ caracteres`);
    if (form.senha !== form.confirmar) lista.push('as duas senhas iguais');
    return lista;
  }, [form]);

  const requisitos = [
    { texto: `Pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres`, ok: form.senha.length >= TAMANHO_MINIMO_DA_SENHA },
    { texto: 'Uma letra', ok: /[a-zA-Z]/.test(form.senha) },
    { texto: 'Um número', ok: /\d/.test(form.senha) },
  ];

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (problemas.length > 0 || enviando) return;
    setEnviando(true);
    setErro('');
    const { error } = await supabase.rpc('resgatar_convite', {
      p_email: form.email.trim().toLowerCase(),
      p_senha: form.senha,
      p_telefone: form.telefone.trim(),
      p_bairro: form.bairro.trim(),
      p_especialidade: form.especialidade.trim() || null,
    });
    if (error) {
      setEnviando(false);
      setErro(traduzirErroDeConvite(error.message));
      return;
    }
    // A conta já existe com a senha escolhida: entra direto, sem passar pelo
    // login de novo. `signInWithPassword` aqui é o mesmo caminho de sempre.
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: form.email.trim().toLowerCase(),
      password: form.senha,
    });
    setEnviando(false);
    if (loginError) {
      setSucesso(true);
      return;
    }
  };

  if (sucesso) {
    return (
      <div className="auth-card">
        <h2>Conta criada</h2>
        <p className="muted">
          Seu acesso está ativo. Entre com o e-mail <b>{form.email.trim().toLowerCase()}</b> e a senha
          que você acabou de definir.
        </p>
        <button className="primary-button full" onClick={onVoltar}>Ir para o login</button>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <h2>Primeiro acesso</h2>
      <p className="muted">
        Use o e-mail que a administração cadastrou para você. A senha é escolhida agora — ninguém
        mais precisa saber qual é.
      </p>
      <form onSubmit={enviar}>
        <label>
          E-mail do convite
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="fiscal@prefeitura.gov.br"
            autoComplete="username"
          />
        </label>

        <label>
          Senha
          <div className="campo-senha">
            <input
              required
              type={mostrarSenha ? 'text' : 'password'}
              value={form.senha}
              onChange={(e) => setForm({ ...form, senha: e.target.value })}
              placeholder="mínimo de 12 caracteres"
              autoComplete="new-password"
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
        </label>

        <label>
          Repita a senha
          <input
            required
            type={mostrarSenha ? 'text' : 'password'}
            value={form.confirmar}
            onChange={(e) => setForm({ ...form, confirmar: e.target.value })}
            placeholder="a mesma senha"
            autoComplete="new-password"
          />
        </label>

        <ul className="requisitos-senha">
          {requisitos.map((requisito) => (
            <li key={requisito.texto} className={requisito.ok ? 'ok' : ''}>
              <Check size={13} aria-hidden="true" /> {requisito.texto}
            </li>
          ))}
        </ul>

        <div className="two-fields">
          <label>
            Telefone <span className="optional">opcional</span>
            <input
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              placeholder="(00) 00000-0000"
              autoComplete="tel"
            />
          </label>
          <label>
            Bairro/região <span className="optional">opcional</span>
            <input
              value={form.bairro}
              onChange={(e) => setForm({ ...form, bairro: e.target.value })}
              placeholder="Sua região"
            />
          </label>
        </div>

        <label>
          Especialidade <span className="optional">opcional</span>
          <input
            value={form.especialidade}
            onChange={(e) => setForm({ ...form, especialidade: e.target.value })}
            placeholder="Ex.: obras e posturas"
          />
        </label>

        {erro && (
          <div className="form-message" role="alert" aria-live="assertive">
            <AlertTriangle size={16} /> {erro}
          </div>
        )}

        <p className="convite-nota">
          <ShieldCheck size={15} aria-hidden="true" />
          Sem convite não há como criar conta: o sistema só aceita o e-mail que a administração
          cadastrou.
        </p>

        <button className="primary-button full" disabled={problemas.length > 0 || enviando}>
          {enviando ? <Loader2 className="spin" size={18} /> : 'Criar meu acesso'}
        </button>
      </form>

      <button className="link-button full" type="button" onClick={onVoltar}>
        Já tenho conta — voltar ao login
      </button>
    </div>
  );
}

/** Mensagens do banco traduzidas para o que a pessoa precisa fazer. */
function traduzirErroDeConvite(mensagem: string): string {
  const texto = (mensagem ?? '').toLowerCase();
  if (texto.includes('convite não encontrado')) {
    return 'Não encontramos um convite para este e-mail. Confira o endereço ou peça um novo convite à administração.';
  }
  if (texto.includes('expirou') || texto.includes('expired')) {
    return 'Este convite expirou. Peça um novo convite à administração.';
  }
  if (texto.includes('já existe uma conta') || texto.includes('already')) {
    return 'Já existe uma conta com este e-mail. Use "Entrar" ou recupere a senha.';
  }
  if (texto.includes('12 caracteres')) return 'A senha precisa ter pelo menos 12 caracteres.';
  if (texto.includes('fetch') || texto.includes('network')) {
    return 'Falha de conexão. Verifique sua internet e tente novamente.';
  }
  return 'Não foi possível concluir o primeiro acesso. Tente novamente em instantes.';
}
