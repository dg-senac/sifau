import { AlternarTema } from '@/components/AlternarTema';
import { FormEvent, useState } from 'react';
import { AlertTriangle, Loader2, MailCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ConviteScreen } from './ConviteScreen';
import { SifauMarcaVertical } from '@/components/Logo';
import { getAuthErrorMessage, logAuthError, solicitarRecuperacaoDeSenha, type ErroDeAuth } from '@/lib/authActions';

/**
 * Tela de entrada.
 *
 * Não existe mais cadastro público: a conta é criada pelo administrador, já
 * ativa, e entregue à pessoa com a senha inicial. Por isso a tela só tem dois
 * caminhos — entrar e recuperar a senha. O formulário de cadastro e a aba
 * "Criar cadastro" saíram junto com o fluxo de aprovação: manter um cadastro
 * que nunca libera acesso seria a pior das duas opções.
 */
export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'recuperar' | 'convite'>('login');
  const [form, setForm] = useState({
    email: '',
    senha: '',
  });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [enviadoPara, setEnviadoPara] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');

    const email = form.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage('Informe um endereço de e-mail válido.');
      return;
    }
    if (mode === 'recuperar') {
      setBusy(true);
      const { error } = await solicitarRecuperacaoDeSenha(email);
      setBusy(false);
      if (error) {
        setMessage(
          error.code === 'recovery_url_not_configured'
            ? 'A recuperação por e-mail ainda não está configurada neste aplicativo (falta o endereço público do app). Peça para a administração redefinir sua senha.'
            : getAuthErrorMessage(error),
        );
        return;
      }
      setEnviadoPara(email);
      return;
    }
    if (!form.senha) {
      setMessage('Informe sua senha.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password: form.senha,
      });
      if (error) {
        logAuthError('login', error, [email, form.senha]);
        setMessage(getAuthErrorMessage(error));
      }
    } catch (error) {
      logAuthError('login', error, [email, form.senha]);
      setMessage(getAuthErrorMessage(error as ErroDeAuth));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme"><AlternarTema /></div>
      <div className="auth-brand">
        <SifauMarcaVertical largura={158} className="auth-marca" />
      </div>
      {mode === 'convite' ? (
        <ConviteScreen onVoltar={() => { setMessage(''); setEnviadoPara(''); setMode('login'); }} />
      ) : (
      <div className="auth-card">
        <h2>
          {mode === 'login' ? 'Bem-vindo de volta' : 'Recuperar acesso'}
        </h2>
        <p className="muted">
          {mode === 'login'
            ? 'Acesse sua central de fiscalização.'
            : 'Informe o e-mail do seu cadastro: enviamos um link para você definir uma senha nova.'}
        </p>
        <form onSubmit={submit}>
          <label>
            E-mail
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="fiscal@prefeitura.gov.br"
            />
          </label>
          {mode === 'login' && (
            <label>
              Senha
              <input
                required
                type="password"
                value={form.senha}
                onChange={(e) => setForm({ ...form, senha: e.target.value })}
                placeholder="Sua senha"
                autoComplete="current-password"
              />
            </label>
          )}
          {message && (
            <div className="form-message" role="status" aria-live="polite">
              <AlertTriangle size={16} />
              {message}
            </div>
          )}
          {enviadoPara && mode === 'recuperar' && (
            <div className="info-message">
              <MailCheck size={16} />
              <span>
                Se existir uma conta com <b>{enviadoPara}</b>, o link de recuperação chegou.
                Ele vale por 1 hora — confira também a caixa de spam.
              </span>
            </div>
          )}
          <button className="primary-button full" disabled={busy}>
            {busy ? (
              <Loader2 className="spin" size={18} />
            ) : mode === 'login' ? (
              'Entrar no SIFAU'
            ) : (
              'Enviar link de recuperação'
            )}
          </button>
        </form>
        {mode === 'login' && (
          <>
            <button
              className="link-button full"
              type="button"
              onClick={() => {
                setMessage('');
                setEnviadoPara('');
                setMode('recuperar');
              }}
            >
              Esqueci minha senha
            </button>
            <button
              className="outline-button full"
              type="button"
              onClick={() => {
                setMessage('');
                setEnviadoPara('');
                setMode('convite');
              }}
            >
              Primeiro acesso — tenho um convite
            </button>
          </>
        )}
        {mode === 'recuperar' && (
          <button
            className="link-button full"
            type="button"
            onClick={() => {
              setMessage('');
              setEnviadoPara('');
              setMode('login');
            }}
          >
            Voltar para o login
          </button>
        )}
      </div>
      )}
      <small className="auth-footer">
        Acesso restrito a fiscais municipais. O acesso é liberado por convite da administração.
        {' · '}
        <a className="link-button" href="#/privacidade">Política de privacidade</a>
      </small>
    </div>
  );
}
