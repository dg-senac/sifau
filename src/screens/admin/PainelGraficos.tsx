import { useId, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, TrendingUp } from 'lucide-react';
import {
  MAIORES, MODULOS_SERIE, completarSerie, dinheiro, mesAtual, rotuloMes,
  totaisDoPeriodo, type ModuloSerie,
} from '@/lib/graficos';
import { useSerieMensal } from './useSerieMensal';
import { GraficoEvolucao } from './GraficoEvolucao';
import { GraficoResolucao } from './GraficoResolucao';
import { GraficoFiscais } from './GraficoFiscais';

const PERIODOS = [
  { meses: 3, rotulo: '3 meses' },
  { meses: 6, rotulo: '6 meses' },
  { meses: 12, rotulo: '12 meses' },
] as const;

const MODULOS = MODULOS_SERIE.map((modulo) => modulo.id);

/**
 * Aba de gráficos do painel administrativo.
 *
 * Estrutura pensada para leitura de gestão, na ordem em que a pergunta
 * aparece: (1) números do período, (2) como o volume evoluiu, (3) a equipe deu
 * conta do que entrou, (4) quem fez o quê. Os controles ficam no topo e valem
 * para a aba inteira; cada bloco também diz o que está mostrando, porque um
 * gráfico sem legenda é decoração.
 */
export function PainelGraficos() {
  const [meses, setMeses] = useState<3 | 6 | 12>(6);
  const [selecionados, setSelecionados] = useState<ModuloSerie[]>([...MODULOS]);
  const [mesRanking, setMesRanking] = useState<string | null>(null);
  const { dados, carregando, erro, recarregar } = useSerieMensal(meses);

  const serie = useMemo(() => (dados ? completarSerie(dados) : []), [dados]);
  const totais = useMemo(() => totaisDoPeriodo(dados), [dados]);
  const mesEscolhido = useMemo(() => {
    if (mesRanking && serie.some((mes) => mes.mes === mesRanking)) return mesRanking;
    const atual = mesAtual();
    const comMovimento = serie.find((mes) => mes.mes === atual && mes.ocorrencias + mes.vistorias + mes.autos > 0);
    if (comMovimento) return comMovimento.mes;
    // Sem movimento no mês corrente: mostra o último mês que teve trabalho.
    return [...serie].reverse().find((mes) => mes.ocorrencias + mes.vistorias + mes.autos + mes.os > 0)?.mes
      ?? serie[serie.length - 1]?.mes
      ?? atual;
  }, [mesRanking, serie]);

  const alternarModulo = (modulo: ModuloSerie) => {
    setSelecionados((atuais) => (atuais.includes(modulo)
      // Nunca deixa o gráfico sem nenhuma série: um quadro vazio não informa.
      ? atuais.length > 1 ? atuais.filter((item) => item !== modulo) : atuais
      : [...MODULOS.filter((item) => atuais.includes(item) || item === modulo)]));
  };

  if (erro) {
    return (
      <div className="admin-graficos-vazio" role="alert">
        <AlertTriangle size={22} />
        <div>
          <strong>Não foi possível carregar os gráficos.</strong>
          <p className="muted">{erro}</p>
          <button className="ghost-button" onClick={() => void recarregar()}>
            <RefreshCw size={16} /> Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  if (carregando && !dados) {
    return (
      <div className="admin-graficos-carregando">
        <RefreshCw className="spin" size={22} />
        <span>Somando os últimos {meses} meses...</span>
      </div>
    );
  }

  if (!dados) return null;

  return (
    <div className="admin-graficos">
      <div className="graficos-controles">
        <div className="periodo" role="group" aria-label="Período dos gráficos">
          {PERIODOS.map((periodo) => (
            <button
              key={periodo.meses}
              className={periodo.meses === meses ? 'active' : ''}
              aria-pressed={periodo.meses === meses}
              onClick={() => setMeses(periodo.meses)}
            >
              {periodo.rotulo}
            </button>
          ))}
        </div>
        <div className="modulos" role="group" aria-label="Módulos no gráfico de evolução">
          {MODULOS.map((modulo) => (
            <button
              key={modulo}
              className={`chip modulo-${modulo} ${selecionados.includes(modulo) ? 'active' : ''}`}
              aria-pressed={selecionados.includes(modulo)}
              onClick={() => alternarModulo(modulo)}
            >
              <span className="ponto" aria-hidden="true" />
              {MAIORES[modulo]}
            </button>
          ))}
        </div>
      </div>

      <ResumoPeriodo totais={totais} meses={meses} inicio={dados.inicio} />

      <GraficoEvolucao dados={{ ...dados, volume: serie }} campos={selecionados} />

      <GraficoResolucao dados={{ ...dados, volume: serie }} />

      <div className="graficos-mes-filtro" role="group" aria-label="Mês do desempenho da equipe">
        <span>Desempenho em</span>
        {serie.map((mes) => (
          <button
            key={mes.mes}
            className={mes.mes === mesEscolhido ? 'active' : ''}
            aria-pressed={mes.mes === mesEscolhido}
            onClick={() => setMesRanking(mes.mes)}
            title={rotuloMes(mes.mes, 'longo')}
          >
            {rotuloMes(mes.mes)}
          </button>
        ))}
      </div>

      <GraficoFiscais dados={{ ...dados, volume: serie }} mes={mesEscolhido} />
    </div>
  );
}

/** Cartões de topo: os números que resumem o período antes de qualquer gráfico. */
function ResumoPeriodo({ totais, meses, inicio }: {
  totais: ReturnType<typeof totaisDoPeriodo>;
  meses: number;
  inicio: string;
}) {
  const gradiente = useId().replace(/:/g, '');
  return (
    <section className="graficos-resumo" aria-label="Resumo do período">
      <article>
        <span className="rotulo">Registros</span>
        <strong>{totais.registros.toLocaleString('pt-BR')}</strong>
        <span className="detalhe">ocorrências em {meses} meses</span>
      </article>
      <article>
        <span className="rotulo">Conclusão</span>
        <strong>{totais.taxaResolucao === null ? '—' : `${totais.taxaResolucao}%`}</strong>
        <span className="detalhe">
          {totais.taxaResolucao === null ? 'sem registros no período' : `${totais.resolvidas} concluídas`}
        </span>
      </article>
      <article>
        <span className="rotulo">Vistorias</span>
        <strong>{totais.vistorias.toLocaleString('pt-BR')}</strong>
        <span className="detalhe">chegadas registradas</span>
      </article>
      <article>
        <span className="rotulo">Autos</span>
        <strong>{totais.autos.toLocaleString('pt-BR')}</strong>
        <span className="detalhe">{totais.valor > 0 ? dinheiro(totais.valor) : 'sem multa lançada'}</span>
      </article>
      <article>
        <span className="rotulo">Ordens de serviço</span>
        <strong>{totais.os.toLocaleString('pt-BR')}</strong>
        <span className="detalhe">emitidas no período</span>
      </article>
      <svg className="graficos-resumo-faixa" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradiente} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--cor-azul)" />
            <stop offset="100%" stopColor="var(--cor-verde)" />
          </linearGradient>
        </defs>
        <rect width="100" height="8" rx="4" fill={`url(#${gradiente})`} opacity=".9" />
      </svg>
      <p className="graficos-resumo-rodape">
        <TrendingUp size={14} aria-hidden="true" /> De {rotuloMes(inicio, 'longo')} até {rotuloMes(mesAtual(), 'longo')}.
      </p>
    </section>
  );
}
