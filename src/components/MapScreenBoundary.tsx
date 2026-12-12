import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { relatarErro } from '@/lib/telemetria';

type Props = { children: ReactNode; onReturn: () => void };
type State = { erro: Error | null };

/** Isola falhas do módulo pesado do mapa para não derrubar a navegação inteira. */
export class MapScreenBoundary extends Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    relatarErro(erro, { origem: 'MapScreenBoundary', componente: info.componentStack ?? '' });
  }

  render(): ReactNode {
    if (!this.state.erro) return this.props.children;
    return (
      <section className="map-error-boundary" role="alert">
        <AlertTriangle size={28} aria-hidden="true" />
        <div>
          <h2>Não foi possível abrir o mapa</h2>
          <p>O restante do aplicativo continua disponível. Tente carregar o mapa novamente ou volte ao início.</p>
        </div>
        <div className="map-error-actions">
          <button className="primary-button" onClick={() => window.location.reload()}>
            <RefreshCw size={16} /> Recarregar mapa
          </button>
          <button className="secondary-button" onClick={this.props.onReturn}>
            <Home size={16} /> Voltar ao início
          </button>
        </div>
      </section>
    );
  }
}
