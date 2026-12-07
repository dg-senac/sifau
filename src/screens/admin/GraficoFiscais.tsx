import { useId } from 'react';
import { useMemo } from 'react';
import {
  MAIORES, MODULOS_SERIE, dinheiro, percentual, rankingDoMes,
  serieDoFiscal, completarSerie, type SerieMensal,
} from '@/lib/graficos';

/** Volume de ocorrências do fiscal = o que não virou vistoria nem auto. */
function ocorrenciasDe(fiscal: { registros: number; vistorias: number; autos: number }): number {
  return Math.max(0, fiscal.registros - fiscal.vistorias - fiscal.autos);
}

/**
 * Desempenho da equipe: barras empilhadas por fiscal no mês escolhido e a
 * minissérie de cada pessoa.
 *
 * `serieDoFiscal` devolve `null` para mês sem registro do fiscal — e o gráfico
 * desenha um vão, não um zero. É a diferença entre "não trabalhou" e "não
 * sabemos", que no painel de gestão é a informação mais importante.
 */
export function GraficoFiscais({ dados, mes }: { dados: SerieMensal; mes: string }) {
  const ranking = useMemo(() => rankingDoMes(dados, mes), [dados, mes]);
  const meses = useMemo(() => completarSerie(dados), [dados]);
  const maior = Math.max(1, ...ranking.map((f) => f.registros));

  if (ranking.length === 0) {
    return (
      <section className="admin-chart">
        <h3>Desempenho da equipe</h3>
        <p className="muted">Nenhum fiscal registrou trabalho neste mês.</p>
        {dados.fiscais_sem_registro.length > 0 && <FiscaisSemRegistro nomes={dados.fiscais_sem_registro.map((f) => f.nome)} />}
      </section>
    );
  }

  return (
    <section className="admin-chart">
      <div className="admin-chart-cabecalho">
        <div>
          <h3>Desempenho da equipe</h3>
          <p className="muted">Registros por fiscal no mês selecionado, separados por módulo.</p>
        </div>
      </div>

      <ul className="ranking-fiscais">
        {ranking.map((fiscal, indice) => (
          <li key={fiscal.nome} className="ranking-fiscal">
            <div className="ranking-topo">
              <span className="ranking-posicao" aria-hidden="true">{indice + 1}</span>
              <strong>{fiscal.nome}</strong>
              <span className="ranking-total">{fiscal.registros} registros</span>
            </div>
            <div className="ranking-barra" aria-hidden="true">
              <div
                className="ranking-barra-total"
                style={{ width: `${percentual(fiscal.registros, maior)}%` }}
              >
                {faixasDoFiscal(fiscal).map(({ id, valor }) => (
                  <span
                    key={id}
                    className="faixa"
                    style={{
                      width: `${(valor / fiscal.registros) * 100}%`,
                      background: `var(--cor-${id === 'ocorrencias' ? 'azul' : id === 'vistorias' ? 'verde' : 'vermelho'})`,
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="ranking-numeros">
              <span><b>{fiscal.resolvidas}</b> concluídas</span>
              <span><b>{fiscal.taxaResolucao ?? '—'}%</b> conclusão</span>
              <span><b>{fiscal.vistorias}</b> vistorias</span>
              <span><b>{fiscal.autos}</b> autos</span>
              {fiscal.valor > 0 && <span><b>{dinheiro(fiscal.valor)}</b> em multas</span>}
            </div>
            <Minisserie valores={serieDoFiscal(dados, fiscal.nome)} meses={meses.map((m) => m.mes)} />
          </li>
        ))}
      </ul>

      <ul className="admin-chart-legenda">
        {MODULOS_SERIE.filter((m) => m.id !== 'os').map((modulo) => (
          <li key={modulo.id}>
            <span className="ponto" style={{ background: `var(--cor-${modulo.id})` }} aria-hidden="true" />
            {MAIORES[modulo.id]}
          </li>
        ))}
      </ul>

      {dados.fiscais_sem_registro.length > 0 && (
        <FiscaisSemRegistro nomes={dados.fiscais_sem_registro.map((f) => f.nome)} />
      )}
    </section>
  );
}

/** Tendência do fiscal: uma faixa fina por mês, com o último valor em destaque. */
function Minisserie({ valores, meses }: { valores: (number | null)[]; meses: string[] }) {
  const gradiente = useId().replace(/:/g, '');
  const maior = Math.max(1, ...valores.map((valor) => valor ?? 0));
  return (
    <div className="minisserie" title="Registros do fiscal mês a mês">
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradiente} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--cor-azul)" stopOpacity=".55" />
            <stop offset="100%" stopColor="var(--cor-azul)" stopOpacity=".08" />
          </linearGradient>
        </defs>
        {valores.map((valor, indice) => {
          if (valor === null) return null;
          const largura = 100 / Math.max(1, valores.length);
          const altura = Math.max(2, (valor / maior) * 22);
          return (
            <rect
              key={meses[indice]}
              x={indice * largura + 0.8}
              y={24 - altura}
              width={Math.max(1.2, largura - 1.6)}
              height={altura}
              rx="1.2"
              fill={`url(#${gradiente})`}
              stroke="var(--cor-azul)"
              strokeOpacity=".35"
              strokeWidth=".5"
            />
          );
        })}
      </svg>
      <span className="minisserie-legenda">
        {valores.every((v) => v === null)
          ? 'sem registros no período'
          : `pico de ${Math.max(...valores.map((v) => v ?? 0))} em um mês`}
      </span>
    </div>
  );
}

function faixasDoFiscal(fiscal: { registros: number; vistorias: number; autos: number }) {
  return [
    { id: 'ocorrencias' as const, valor: ocorrenciasDe(fiscal) },
    { id: 'vistorias' as const, valor: fiscal.vistorias },
    { id: 'autos' as const, valor: fiscal.autos },
  ].filter((faixa) => faixa.valor > 0 && fiscal.registros > 0);
}

function FiscaisSemRegistro({ nomes }: { nomes: string[] }) {
  return (
    <p className="aviso-sem-registro" role="note">
      <strong>Sem registro no período:</strong> {nomes.join(', ')}. Conta ativa, mas nenhum
      trabalho lançado — vale conversar com a pessoa antes de cobrar número.
    </p>
  );
}
