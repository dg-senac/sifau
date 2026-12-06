import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { relatarErro } from '@/lib/telemetria';

type Props = { children: ReactNode };
type State = { erro: Error | null };

/**
 * Fronteira de erro global.
 *
 * Sem ela, um erro de renderização derrubava o app inteiro numa tela branca —
 * e, num aparelho de fiscal em campo, isso significa perder o contexto do
 * trabalho. Com ela, o app mostra uma tela de recuperação com o que fazer:
 * recarregar (a fila offline mora no aparelho e não é tocada) ou voltar ao
 * início limpando a rota.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    relatarErro(erro, { origem: 'ErrorBoundary', componente: info.componentStack ?? '' });
  }

  private recarregar = (): void => {
    window.location.reload();
  };

  private voltarAoInicio = (): void => {
    // Limpa a rota para não voltar ao mesmo estado que quebrou.
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    window.location.reload();
  };

  render(): ReactNode {
    const { erro } = this.state;
    if (!erro) return this.props.children;

    return (
      <div className="auth-page">
        <div className="auth-card">
          <AlertTriangle size={28} aria-hidden="true" />
          <h2>Algo não saiu como esperado</h2>
          <p className="muted">
            O aplicativo encontrou um erro e parou esta tela. Seus registros
            offline continuam guardados neste aparelho — recarregar não apaga
            nada. Se o erro se repetir, fale com a administração do SIFAU.
          </p>
          <button className="primary-button full" onClick={this.recarregar}>
            <RefreshCw size={16} aria-hidden="true" /> Recarregar o aplicativo
          </button>
          <button className="ghost-button full" onClick={this.voltarAoInicio}>
            Voltar ao início
          </button>
        </div>
      </div>
    );
  }
}
