import { caminhoDaSerie, rotuloMes, escalaMaxima, type SerieMensal } from '@/lib/graficos';

/**
 * Situação das ocorrências mês a mês: quantas nasceram, quantas foram
 * resolvidas e quantas ficaram pendentes/escalonadas.
 *
 * São duas leituras no mesmo quadro: a **área** mostra o que foi resolvido;
 * a **linha** mostra o que foi registrado. Área encostando na linha = mês em
 * que a equipe deu conta do que entrou. Área baixa com linha alta = acúmulo,
 * que é exatamente o que um painel de gestão precisa mostrar.
 */
export function GraficoResolucao({ dados }: { dados: SerieMensal }) {
  const meses = dados.volume;
  const maior = escalaMaxima(meses, ['ocorrencias']);
  const registrados = meses.map((mes) => mes.ocorrencias);
  const resolvidas = meses.map((mes) => mes.resolvidas);
  const linhas = caminhoDaSerie(registrados, 100, 100, maior);
  const areaResolvida = `${caminhoDaSerie(resolvidas, 100, 100, maior)} L100,100 L0,100 Z`;
  const pendentes = meses.reduce((soma, mes) => soma + mes.pendentes, 0);
  const escalonadas = meses.reduce((soma, mes) => soma + mes.escalonadas, 0);

  return (
    <figure className="admin-chart">
      <figcaption className="admin-chart-cabecalho">
        <div>
          <h3>Entrou × saiu</h3>
          <p className="muted">A linha é o que foi registrado; a área azul é o que foi concluído.</p>
        </div>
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
          aria-label={`Concluídas por mês: ${meses.map((mes) => `${rotuloMes(mes.mes)}: ${mes.resolvidas} de ${mes.ocorrencias}`).join('; ')}`}
        >
          {[0, 50, 100].map((y) => (
            <line key={y} x1="0" y1={y} x2="100" y2={y} className="grade" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={areaResolvida} className="area-resolvida" />
          <path d={linhas} className="linha-registrada" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>

      <ul className="admin-chart-meses" aria-hidden="true">
        {meses.map((mes, indice) => (
          <li key={mes.mes} className={indice === meses.length - 1 ? 'atual' : ''}>{rotuloMes(mes.mes)}</li>
        ))}
      </ul>

      <dl className="admin-chart-resumo">
        <div><dt>Pendentes hoje</dt><dd>{pendentes.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Escalonadas</dt><dd>{escalonadas.toLocaleString('pt-BR')}</dd></div>
        <div><dt>Concluídas no período</dt><dd>{resolvidas.reduce((a, b) => a + b, 0).toLocaleString('pt-BR')}</dd></div>
      </dl>
    </figure>
  );
}
