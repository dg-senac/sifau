import { ArrowLeft, ShieldCheck } from 'lucide-react';

/**
 * Política de privacidade do SIFAU (LGPD).
 *
 * Página pública (`#/privacidade`): precisa estar acessível sem login, porque
 * é o link exigido pela Play Store e a referência para quem se cadastra.
 * O conteúdo descreve o que o app realmente coleta — se o app mudar, esta
 * página muda junto (ver PLANO_DE_EXECUCAO.md, passo 17).
 */
export function PrivacyScreen() {
  const voltar = () => {
    // `history.back()` preserva de onde a pessoa veio (login ou "Mais").
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '#/home';
  };

  return (
    <div className="privacy-page">
      <header className="privacy-header">
        <button className="ghost-button compact" onClick={voltar} aria-label="Voltar">
          <ArrowLeft size={18} aria-hidden="true" /> Voltar
        </button>
        <div className="brand">
          <ShieldCheck aria-hidden="true" />
          <div>
            <strong>SIFAU</strong>
            <small>Política de privacidade</small>
          </div>
        </div>
      </header>

      <main className="privacy-content">
        <h1>Política de privacidade</h1>
        <p className="muted">Última atualização: dezembro de 2026.</p>

        <h2>Quem somos</h2>
        <p>
          O SIFAU — Sistema de Fiscalização Ambiental Urbana — é uma ferramenta de
          uso restrito de fiscais municipais. Esta política descreve quais dados o
          aplicativo trata, para quê e por quanto tempo.
        </p>

        <h2>Dados que tratamos</h2>
        <ul>
          <li>
            <strong>Identificação e contato:</strong> nome, e-mail, telefone,
            bairro de atuação e especialidade, informados no cadastro e usados
            para autenticação e contato da administração.
          </li>
          <li>
            <strong>Registros de fiscalização:</strong> ocorrências, vistorias,
            autos de infração, fotos e assinaturas anexadas — conteúdo do
            trabalho de fiscalização, com finalidade administrativa e de
            instrução de processos.
          </li>
          <li>
            <strong>Localização:</strong> durante o turno, a localização é
            registrada para acompanhamento da equipe em campo e para conferir a
            proximidade do fiscal em relação ao local da ocorrência. O
            acompanhamento é contínuo enquanto o rastreio está ativo e pode ser
            desligado no perfil.
          </li>
          <li>
            <strong>Trilha de auditoria:</strong> registro de alterações de
            status, exportações, aprovações de conta e ações administrativas,
            para prestação de contas.
          </li>
          <li>
            <strong>Dados técnicos:</strong> identificadores de notificação
            push do aparelho, quando a pessoa autoriza o recebimento de avisos.
          </li>
        </ul>

        <h2>Base legal e finalidade</h2>
        <p>
          O tratamento decorre do exercício de função pública de fiscalização
          ambiental, do cumprimento de obrigação legal e do consentimento para
          os dados opcionais (notificações e localização durante o turno).
          Os dados não são usados para publicidade nem vendidos.
        </p>

        <h2>Compartilhamento</h2>
        <p>
          Os dados ficam armazenados em infraestrutura de banco de dados e
          armazenamento de arquivos contratada para o serviço, com acesso
          restrito. Nenhum dado é compartilhado com terceiros para fins
          comerciais.
        </p>

        <h2>Segurança e retenção</h2>
        <p>
          O acesso é controlado por autenticação e regras de permissão no banco.
          Anexos ficam em repositório privado e só são entregues por links
          temporários e assinados. Os registros de fiscalização são mantidos
          pelo prazo necessário à instrução dos processos e às obrigações de
          arquivo público; a conta de fiscal pode ser desativada pela
          administração.
        </p>

        <h2>Seus direitos</h2>
        <p>
          Você pode solicitar confirmação de tratamento, correção de dados
          cadastrais, informação sobre compartilhamento e revisão de dados
          pessoais. No app, dados de perfil podem ser corrigidos em
          <strong> Mais → Meu perfil</strong>. Para os demais pedidos, procure a
          administração do SIFAU no órgão em que você atua.
        </p>

        <h2>Contato</h2>
        <p>
          Dúvidas sobre esta política podem ser encaminhadas à equipe
          responsável pelo SIFAU no órgão municipal de fiscalização ambiental.
        </p>
      </main>
    </div>
  );
}
