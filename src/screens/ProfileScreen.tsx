import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getAuthErrorMessage, signOut, trocarSenhaComSenhaAtual } from '@/lib/authActions';
import { TAMANHO_MINIMO_DA_SENHA, validarNovaSenha } from '@/lib/recuperacaoDeSenha';
import { Fiscal } from '@/lib/types';
import { NoticeCard } from '@/components/ui';
import { buildFotoPerfilPath, getSignedUrl, uploadAnexo, urlComCacheBuster } from '@/lib/storage';
import { fileUtils } from '@/lib/fileUtils';
import { ProfilePhotoCropper } from '@/components/ProfilePhotoCropper';
import { PhotoSourceDialog } from '@/components/PhotoSourceDialog';

/** Data da conta no formato da tela (`11/12/2026`), sem depender do fuso do aparelho. */
function formatarDataDaConta(iso: string | undefined): string | null {
  if (!iso) return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Recife',
  }).format(data);
}

function mensagemDaFalhaDaFoto(error: unknown): string {
  const detalhe = error instanceof Error ? error.message : String(error ?? '');
  if (/foto_perfil|schema cache|column .*does not exist/i.test(detalhe)) {
    return 'O banco ainda não reconhece a foto de perfil. A atualização 20261212000000_foto_de_perfil.sql precisa estar aplicada.';
  }
  if (/row-level security|permission denied|not authorized|42501/i.test(detalhe)) {
    return 'O servidor não autorizou salvar a foto. Confira a sessão e as permissões da conta.';
  }
  return 'Não foi possível trocar a foto. Verifique a conexão e tente novamente.';
}

export function ProfileScreen({ fiscal, onUpdated }: { fiscal: Fiscal | null; onUpdated: () => void }) {
  const [nome, setNome] = useState(fiscal?.nome ?? '');
  const [telefone, setTelefone] = useState(fiscal?.telefone ?? '');
  const [bairro, setBairro] = useState(fiscal?.bairro ?? '');
  const [especialidade, setEspecialidade] = useState(fiscal?.especialidade ?? '');
  const [notifAtribuicao, setNotifAtribuicao] = useState(fiscal?.notif_atribuicao ?? true);
  const [notifSla, setNotifSla] = useState(fiscal?.notif_sla ?? true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacaoDaSenha, setConfirmacaoDaSenha] = useState('');
  const [erroDeSenha, setErroDeSenha] = useState('');
  const [senhaTrocada, setSenhaTrocada] = useState(false);
  const [trocandoSenha, setTrocandoSenha] = useState(false);

  // Cartão "Minha Conta": foto de perfil, e-mail confirmado e data da conta.
  // `emailConfirmado` é `null` enquanto não se sabe (a consulta ainda não
  // voltou ou falhou) — nesse caso o selo mostra o estado da conta, como
  // antes, em vez de afirmar uma verificação que não foi conferida.
  const [emailConfirmado, setEmailConfirmado] = useState<boolean | null>(null);
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [fotoPrevia, setFotoPrevia] = useState<string | null>(null);
  const [arquivoParaRecorte, setArquivoParaRecorte] = useState<File | null>(null);
  const [mostrarOpcoesFoto, setMostrarOpcoesFoto] = useState(false);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [erroFoto, setErroFoto] = useState('');
  const tentativasUrlFoto = useRef(0);
  const inputFotoRef = useRef<HTMLInputElement>(null);
  const inputSelfieRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNome(fiscal?.nome ?? '');
    setTelefone(fiscal?.telefone ?? '');
    setBairro(fiscal?.bairro ?? '');
    setEspecialidade(fiscal?.especialidade ?? '');
    setNotifAtribuicao(fiscal?.notif_atribuicao ?? true);
    setNotifSla(fiscal?.notif_sla ?? true);
  }, [fiscal?.id, fiscal?.nome, fiscal?.telefone, fiscal?.bairro, fiscal?.especialidade, fiscal?.notif_atribuicao, fiscal?.notif_sla]);

  useEffect(() => {
    let cancelado = false;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (cancelado || error) return;
      setEmailConfirmado(Boolean(data.user?.email_confirmed_at));
    });
    return () => { cancelado = true; };
  }, []);

  // A foto mora no bucket privado: a tela pede a URL assinada na hora de
  // exibir. Sem caminho (ou sem URL), o cartão mostra a inicial do nome.
  const caminhoFoto = fiscal?.foto_perfil ?? null;
  useEffect(() => {
    setErroFoto('');
    tentativasUrlFoto.current = 0;
    if (!caminhoFoto) {
      setFotoUrl(null);
      return;
    }
    let cancelado = false;
    void getSignedUrl(caminhoFoto)
      .then((url) => { if (!cancelado) { setFotoUrl(urlComCacheBuster(url)); setErroFoto(''); } })
      .catch((error: unknown) => {
        if (cancelado) return;
        setFotoUrl(null);
        console.error('Não foi possível carregar a foto de perfil:', error);
        setErroFoto('A foto está salva, mas não pôde ser carregada agora. Tente novamente.');
      });
    return () => { cancelado = true; };
  }, [caminhoFoto]);

  const renovarUrlFoto = async () => {
    if (!caminhoFoto) return;
    tentativasUrlFoto.current += 1;
    if (tentativasUrlFoto.current > 1) {
      setErroFoto('A foto está salva, mas não pôde ser carregada. Você pode tentar novamente.');
      return;
    }
    try {
      const url = await getSignedUrl(caminhoFoto);
      setFotoUrl(urlComCacheBuster(url));
      setErroFoto('');
    } catch (error) {
      console.error('Não foi possível renovar a URL da foto:', error);
      setErroFoto('A foto está salva, mas não pôde ser carregada. Você pode tentar novamente.');
    }
  };

  const tentarCarregarFoto = async () => {
    tentativasUrlFoto.current = 0;
    setErroFoto('');
    await renovarUrlFoto();
  };

  const selecionarFoto = (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0];
    // Permite escolher o mesmo arquivo de novo depois de um erro.
    event.target.value = '';
    setMostrarOpcoesFoto(false);
    if (!arquivo || !fiscal) return;

    setErroFoto('');
    if (!fileUtils.validateFileType(arquivo)) {
      setErroFoto('Escolha uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (!fileUtils.validateFileSize(arquivo)) {
      setErroFoto(`A imagem excede o limite de ${fileUtils.LIMITE_MB} MB.`);
      return;
    }
    setArquivoParaRecorte(arquivo);
  };

  const salvarFotoRecortada = async (dataUrl: string) => {
    if (!fiscal) return;
    setEnviandoFoto(true);
    setErroFoto('');
    setFotoPrevia(dataUrl);
    try {
      const caminho = buildFotoPerfilPath(fiscal.id);
      await uploadAnexo(caminho, dataUrl);
      const { data, error } = await supabase
        .from('fiscais')
        .update({ foto_perfil: caminho })
        .eq('id', fiscal.id)
        .select('foto_perfil')
        .maybeSingle();
      if (error) throw error;
      // Confirma que o caminho ficou persistido antes de dar a operação por salva.
      if (data?.foto_perfil !== caminho) {
        throw new Error('O banco não confirmou a gravação da foto de perfil.');
      }
      onUpdated();
      try {
        const url = await getSignedUrl(caminho);
        setFotoUrl(urlComCacheBuster(url));
        setFotoPrevia(null);
        setErroFoto('');
      } catch (error) {
        // O caminho já foi confirmado; mantém o recorte local até conseguir
        // renovar a URL privada na próxima tentativa.
        console.error('Foto salva; não foi possível renovar a URL de exibição:', error);
        setErroFoto('Foto salva. A imagem será carregada novamente quando a conexão voltar.');
      }
      setArquivoParaRecorte(null);
    } catch (error) {
      console.error('Erro ao trocar a foto de perfil:', error);
      setFotoPrevia(null);
      setErroFoto(mensagemDaFalhaDaFoto(error));
    } finally {
      setEnviandoFoto(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!fiscal) return;
    if (nome.trim().length < 2 || !telefone.trim() || !bairro.trim()) {
      setMessage('Preencha nome, telefone e bairro/região.');
      return;
    }

    setSaving(true);
    setSaved(false);
    setMessage('');
    const { error } = await supabase
      .from('fiscais')
      .update({
        nome: nome.trim(),
        telefone: telefone.trim(),
        bairro: bairro.trim(),
        especialidade: especialidade.trim() || null,
        notif_atribuicao: notifAtribuicao,
        notif_sla: notifSla,
      })
      .eq('id', fiscal.id);

    setSaving(false);
    if (error) {
      console.error('Erro ao salvar perfil:', error);
      setMessage('Não foi possível salvar as alterações. Tente novamente.');
      return;
    }
    setSaved(true);
    onUpdated();
  };

  const trocarSenha = async (event: FormEvent) => {
    event.preventDefault();
    setErroDeSenha('');
    setSenhaTrocada(false);

    if (!fiscal?.email) {
      setErroDeSenha('Não foi possível identificar seu e-mail. Entre novamente.');
      return;
    }
    if (!senhaAtual) {
      setErroDeSenha('Informe a senha atual.');
      return;
    }

    const problema = validarNovaSenha({
      senha: novaSenha,
      confirmacao: confirmacaoDaSenha,
      senhaAtual,
    });
    if (problema) {
      setErroDeSenha(problema);
      return;
    }

    setTrocandoSenha(true);
    const { error, senhaAtualIncorreta } = await trocarSenhaComSenhaAtual({
      email: fiscal.email,
      senhaAtual,
      novaSenha,
    });
    setTrocandoSenha(false);

    if (error) {
      setErroDeSenha(
        senhaAtualIncorreta ? 'Senha atual incorreta.' : getAuthErrorMessage(error),
      );
      return;
    }

    setSenhaAtual('');
    setNovaSenha('');
    setConfirmacaoDaSenha('');
    setSenhaTrocada(true);
  };

  const dataDaConta = formatarDataDaConta(fiscal?.created_at);
  const fotoExibida = fotoPrevia ?? fotoUrl;
  const inicial = fiscal?.nome?.trim().charAt(0).toUpperCase() || 'F';

  return (
    <>
      <div className="page-title conta-titulo">
        <Mail size={24} className="conta-titulo-icone" aria-hidden="true" />
        <h1>Minha Conta</h1>
      </div>

      <section className="conta-card" aria-label="Dados da conta">
        <div className="conta-topo">
          <button
            type="button"
            className="conta-avatar-botao"
            onClick={() => setMostrarOpcoesFoto(true)}
            disabled={enviandoFoto || !fiscal}
            aria-label="Alterar foto de perfil"
            aria-haspopup="dialog"
            title="Alterar foto de perfil"
          >
            {fotoExibida ? (
              <img
                src={fotoExibida}
                alt=""
                onLoad={() => { tentativasUrlFoto.current = 0; setErroFoto(''); }}
                onError={() => { void renovarUrlFoto(); }}
              />
            ) : (
              <span aria-hidden="true">{inicial}</span>
            )}
            <span className="conta-avatar-camera" aria-hidden="true">
              {enviandoFoto ? <Loader2 size={16} className="spin" /> : <Camera size={16} />}
            </span>
          </button>
          <input
            ref={inputFotoRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={selecionarFoto}
            aria-label="Escolher foto de perfil"
          />
          <input
            ref={inputSelfieRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="user"
            className="sr-only"
            onChange={selecionarFoto}
            aria-label="Tirar selfie com a câmera frontal"
          />
          <div className="conta-info">
            <b>{fiscal?.nome ?? 'Fiscal'}</b>
            <span className="conta-email">{fiscal?.email}</span>
            <span className="conta-status">
              {fiscal?.ativo ? 'Conta ativa — logado neste dispositivo' : 'Conta inativa — fale com a administração'}
            </span>
            <div className="conta-meta">
              {emailConfirmado === true ? (
                <span className="status-pill active">
                  <BadgeCheck size={14} /> Verificado
                </span>
              ) : emailConfirmado === false ? (
                <span className="status-pill pending">
                  <BadgeCheck size={14} /> Não verificado
                </span>
              ) : (
                <span className={`status-pill ${fiscal?.ativo ? 'active' : 'inactive'}`}>
                  <BadgeCheck size={14} /> {fiscal?.ativo ? 'Ativo' : 'Inativo'}
                </span>
              )}
              {dataDaConta && <span className="conta-data">{dataDaConta}</span>}
            </div>
          </div>
        </div>
        {erroFoto ? (
          <div className="conta-dica-erro" role="alert">
            <p className="conta-dica erro">{erroFoto}</p>
            {caminhoFoto && !fotoExibida && <button type="button" className="conta-tentar-foto" onClick={() => void tentarCarregarFoto()}>Tentar carregar foto</button>}
          </div>
        ) : (
          <p className="conta-dica">{enviandoFoto ? 'Enviando foto...' : 'Toque na foto para alterar'}</p>
        )}
      </section>

      {mostrarOpcoesFoto && <PhotoSourceDialog
        onChooseFile={() => inputFotoRef.current?.click()}
        onTakeSelfie={() => inputSelfieRef.current?.click()}
        onCancel={() => setMostrarOpcoesFoto(false)}
      />}

      {arquivoParaRecorte && <ProfilePhotoCropper
        file={arquivoParaRecorte}
        saving={enviandoFoto}
        error={erroFoto}
        onCancel={() => { if (!enviandoFoto) { setArquivoParaRecorte(null); setErroFoto(''); } }}
        onSave={salvarFotoRecortada}
      />}

      <button className="conta-sair" onClick={() => void signOut()}>
        <ArrowLeft size={20} /> Sair desta Conta
      </button>

      <form className="form-card" onSubmit={save}>
        <div className="form-section">
          <h2>Dados pessoais</h2>
          <label>
            Nome completo
            <input value={nome} onChange={(event) => setNome(event.target.value)} required />
          </label>
          <div className="two-fields">
            <label>
              Telefone
              <input value={telefone} onChange={(event) => setTelefone(event.target.value)} required />
            </label>
            <label>
              Bairro de atuação
              <input value={bairro} onChange={(event) => setBairro(event.target.value)} required />
            </label>
          </div>
          <label>
            Especialidade <span className="optional">(opcional)</span>
            <input
              value={especialidade}
              onChange={(event) => setEspecialidade(event.target.value)}
              placeholder="Ex: Meio ambiente, Posturas, Trânsito"
            />
          </label>
        </div>

        <div className="form-section">
          <h2>Notificações</h2>
          <div className="toggle-row">
            <button
              type="button"
              role="switch"
              aria-label="Avisar quando uma ocorrência for atribuída a mim"
              className={`toggle ${notifAtribuicao ? 'on' : ''}`}
              disabled title="Atribuição de trabalho desativada nesta fase"
              aria-checked={notifAtribuicao}
            ><i /></button>
            <span>Avisos de atribuição (indisponíveis nesta fase; preferência preservada)</span>
          </div>
          <div className="toggle-row">
            <button
              type="button"
              role="switch"
              aria-label="Avisar quando o prazo estiver próximo do fim"
              className={`toggle ${notifSla ? 'on' : ''}`}
              onClick={() => setNotifSla((value) => !value)}
              aria-checked={notifSla}
            ><i /></button>
            <span>Avisar quando o prazo de SLA estiver próximo do fim</span>
          </div>
        </div>

        {message && <div className="form-message" role="alert">{message}</div>}
        {saved && <div className="info-message"><Bell size={15} />Perfil e preferências atualizados.</div>}

        <button className="primary-button full" disabled={saving || !fiscal} type="submit">
          <Save size={17} /> {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </form>

      <form className="form-card compact" onSubmit={trocarSenha}>
        <div className="form-section">
          <h2>Trocar senha</h2>
          <p className="muted">
            A troca pede a senha atual: aparelho emprestado com sessão aberta não basta para
            tomar a conta. Ao trocar, os outros aparelhos conectados precisam entrar de novo.
          </p>
        </div>
        <div className="form-section">
          <label>
            Senha atual
            <input
              type="password"
              autoComplete="current-password"
              value={senhaAtual}
              onChange={(event) => setSenhaAtual(event.target.value)}
              placeholder="A senha que você usa hoje"
            />
          </label>
          <div className="two-fields">
            <label>
              Nova senha
              <input
                type="password"
                autoComplete="new-password"
                value={novaSenha}
                onChange={(event) => setNovaSenha(event.target.value)}
                placeholder={`${TAMANHO_MINIMO_DA_SENHA}+ caracteres`}
              />
            </label>
            <label>
              Repita a nova
              <input
                type="password"
                autoComplete="new-password"
                value={confirmacaoDaSenha}
                onChange={(event) => setConfirmacaoDaSenha(event.target.value)}
                placeholder="Igual à da esquerda"
              />
            </label>
          </div>
        </div>

        {erroDeSenha && <div className="form-message" role="alert">{erroDeSenha}</div>}
        {senhaTrocada && (
          <div className="info-message">
            <CheckCircle2 size={15} />
            Senha alterada. Os outros aparelhos precisarão entrar de novo.
          </div>
        )}

        <button className="primary-button full" disabled={trocandoSenha || !fiscal} type="submit">
          <KeyRound size={17} /> {trocandoSenha ? 'Trocando...' : 'Trocar senha'}
        </button>
      </form>

      <NoticeCard
        icon={<ShieldCheck size={17} />}
        title="SIFAU · Sistema Municipal de Fiscalização e Atendimento Urbano"
        text="Versão 1.2 · Dados protegidos por autenticação e auditoria imutável."
      />
    </>
  );
}
