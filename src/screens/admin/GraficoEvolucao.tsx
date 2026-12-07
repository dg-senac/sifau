import { useId } from 'react';
import {
  MAIORES, faixasEmpilhadas, rotuloMes, escalaEmpilhada, variacaoMes,
  type SerieMensal, type ModuloSerie, type VolumeMes,
} from '@/lib/graficos';

/**
 * Gráfico de evolução mensal (série empilhada por módulo).
 *
 * Sem biblioteca: SVG à mão, ~1 kB. A biblioteca de gráficos custaria centenas
 * de kB no aparelho de quem trabalha em campo, para desenhar meia dúzia de
 * faixas. O SVG é esticado (`preserveAspectRatio="none"`) e o texto vive em
 * HTML por cima, então o rótulo não deforma junto com o desenho.
 */
export function GraficoEvolucao({ dados, campos }: {
  dados: SerieMensal;
  campos: readonly ModuloSerie[];
}) {
  const meses = dados.volume;
  const maior = escalaEmpilhada(meses, campos);
  const faixas = faixasEmpilhadas(meses, campos, 100, 100);
  const variacao = variacaoMes(meses, 'ocorrencias');
  const gradiente = useId().replace(/:/g, '');

  return (
    <figure className="admin-chart">
      <figcaption className="admin-chart-cabecalho">
        <div>
          <h3>Evolução mês a mês</h3>
          <p className="muted">Registros criados em cada mês, somando os módulos selecionados.</p>
        </div>
        {variacao !== null && (
          <span className={`variacao ${variacao > 0 ? 'sobe' : variacao < 0 ? 'desce' : 'estavel'}`}>
            {variacao > 0 ? '▲' : variacao < 0 ? '▼' : '■'} {Math.abs(variacao)}%
            <small> ocorrências vs mês anterior</small>
          </span>
        )}
      </figcaption>

      <div className="admin-chart-corpo">
        <div className="admin-chart-eixo" aria-hidden="true">
          <span>{maior}</span>
          <span>{Math.round(maior / 2)}</span>
          <span>0</span>
        </div>
        <svg
          className="admin-chart-svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Evolução mensal: ${meses.map((mes) => `${rotuloMes(mes.mes)} com ${totalDoMes(mes, campos)} registros`).join('; ')}`}
        >
          <defs>
            {campos.map((campo) => (
              <linearGradient key={campo} id={`${gradiente}-${campo}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={`var(--cor-${campo})`} stopOpacity="0.95" />
                <stop offset="100%" stopColor={`var(--cor-${campo})`} stopOpacity="0.55" />
              </linearGradient>
            ))}
          </defs>
          {[0, 50, 100].map((y) => (
            <line key={y} x1="0" y1={y} x2="100" y2={y} className="grade" vectorEffect="non-scaling-stroke" />
          ))}
          {faixas.map(({ campo, area }) => (
            <path
              key={campo}
              d={area}
              fill={`url(#${gradiente}-${campo})`}
              stroke={`var(--cor-${campo})`}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>

      <ul className="admin-chart-meses" aria-hidden="true">
        {meses.map((mes, indice) => (
          <li key={mes.mes} className={indice === meses.length - 1 ? 'atual' : ''}>
            {rotuloMes(mes.mes)}
          </li>
        ))}
      </ul>

      <ul className="admin-chart-legenda">
        {campos.map((campo) => (
          <li key={campo}>
            <span className="ponto" style={{ background: `var(--cor-${campo})` }} aria-hidden="true" />
            {MAIORES[campo]}
            <strong>{meses.reduce((soma, mes) => soma + mes[campo], 0)}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function totalDoMes(mes: VolumeMes, campos: readonly ModuloSerie[]): number {
  return campos.reduce((soma, campo) => soma + mes[campo], 0);
}
