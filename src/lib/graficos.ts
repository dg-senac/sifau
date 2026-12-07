// ============================================================================
// SIFAU — Dados dos gráficos do painel
// ============================================================================
// Tudo aqui é função pura: recebe o JSON de `get_dashboard_monthly()` e
// devolve o que a tela desenha. Sem SVG, sem DOM e sem Supabase — assim o
// teste unitário consegue cobrir meses vazios, série incompleta e valores
// nulos, que são exatamente os casos em que um gráfico "bonito" mente.
//
// Regra que vale para o arquivo inteiro: **indisponível não é zero**. Um mês
// sem consulta é `null` e aparece como "—"; um mês consultado e sem registro
// é `0` e aparece como zero. Confundir os dois faria a série despencar no
// gráfico quando, na verdade, os dados só não chegaram.
// ============================================================================

/** Ordem dos meses em português, sem depender do locale do aparelho. */
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Módulos que a série mensal acompanha, na ordem em que aparecem na tela. */
export const MODULOS_SERIE = [
  { id: 'ocorrencias', rotulo: 'Ocorrências', cor: 'azul' },
  { id: 'vistorias', rotulo: 'Vistorias', cor: 'verde' },
  { id: 'autos', rotulo: 'Autos', cor: 'vermelho' },
  { id: 'os', rotulo: 'Ordens de serviço', cor: 'amarelo' },
] as const;

/** Rótulo de cada módulo pelo id — evita duplicar a lista na tela. */
export const MAIORES: Record<ModuloSerie, string> = Object.fromEntries(
  MODULOS_SERIE.map((modulo) => [modulo.id, modulo.rotulo]),
) as Record<ModuloSerie, string>;

export type ModuloSerie = (typeof MODULOS_SERIE)[number]['id'];

export type VolumeMes = {
  mes: string;
  ocorrencias: number;
  resolvidas: number;
  pendentes: number;
  escalonadas: number;
  vistorias: number;
  autos: number;
  os: number;
};

export type FiscalMes = {
  mes: string;
  nome: string;
  registros: number;
  resolvidas: number;
  vistorias: number;
  autos: number;
  valor: number;
};

export type SerieMensal = {
  meses: number;
  inicio: string;
  volume: VolumeMes[];
  status: { mes: string; resolvidas: number; pendentes: number; escalonadas: number }[];
  fiscais: FiscalMes[];
  fiscais_sem_registro: { nome: string; criado_em: string }[];
};

/** `2026-07-01` → `jul/26`; `2026-07-01` + `longo` → `julho de 2026`. */
export function rotuloMes(mes: string, formato: 'curto' | 'longo' = 'curto'): string {
  const [ano, mesNumero] = mes.slice(0, 7).split('-');
  const indice = Number(mesNumero) - 1;
  if (!Number.isInteger(indice) || indice < 0 || indice > 11) return mes;
  return formato === 'curto'
    ? `${MESES_CURTOS[indice]}/${ano.slice(2)}`
    : `${MESES_LONGOS[indice]} de ${ano}`;
}

/** Mês de hoje no fuso de Recife (o app inteiro trabalha nesse fuso). */
export function mesAtual(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Recife', year: 'numeric', month: '2-digit',
  }).format(agora);
  return `${partes}-01`;
}

/**
 * Completa a série com os meses que o banco não devolveu.
 *
 * `get_dashboard_monthly()` já devolve uma linha por mês, mas a tela não pode
 * depender disso: se a resposta vier incompleta (versão antiga da função, cache
 * ou erro parcial), o gráfico precisa mostrar o vazio como vazio, em vez de
 * desenhar uma linha contínua que nunca existiu.
 */
export function completarSerie(dados: SerieMensal | null | undefined): VolumeMes[] {
  if (!dados || !Array.isArray(dados.volume)) return [];
  const porMes = new Map(dados.volume.map((m) => [m.mes, m]));
  return Array.from({ length: Math.max(0, dados.meses) }, (_, indice) => {
    const base = new Date(`${dados.inicio}T12:00:00`);
    base.setMonth(base.getMonth() + indice);
    const chave = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-01`;
    const existente = porMes.get(chave);
    return existente ?? {
      mes: chave, ocorrencias: 0, resolvidas: 0, pendentes: 0,
      escalonadas: 0, vistorias: 0, autos: 0, os: 0,
    };
  });
}

export type TotaisSerie = {
  registros: number;
  vistorias: number;
  autos: number;
  os: number;
  resolvidas: number;
  valor: number;
  taxaResolucao: number | null;
};

/** Soma do período. `taxaResolucao` é `null` quando não houve registro. */
export function totaisDoPeriodo(dados: SerieMensal | null | undefined): TotaisSerie {
  const meses = completarSerie(dados);
  const registros = meses.reduce((soma, m) => soma + m.ocorrencias, 0);
  const resolvidas = meses.reduce((soma, m) => soma + m.resolvidas, 0);
  return {
    registros,
    vistorias: meses.reduce((soma, m) => soma + m.vistorias, 0),
    autos: meses.reduce((soma, m) => soma + m.autos, 0),
    os: meses.reduce((soma, m) => soma + m.os, 0),
    resolvidas,
    valor: (dados?.fiscais ?? []).reduce((soma, f) => soma + (Number(f.valor) || 0), 0),
    taxaResolucao: registros > 0 ? Math.round((resolvidas / registros) * 100) : null,
  };
}

/** Variação percentual do último mês fechado contra o anterior. */
export function variacaoMes(meses: VolumeMes[], campo: ModuloSerie | 'resolvidas' = 'ocorrencias'): number | null {
  if (meses.length < 2) return null;
  const atual = meses[meses.length - 1][campo];
  const anterior = meses[meses.length - 2][campo];
  if (!anterior) return atual ? 100 : null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** Máximo da escala do gráfico — nunca zero, para não dividir por zero. */
export function escalaMaxima(meses: VolumeMes[], campos: readonly ModuloSerie[]): number {
  const maior = Math.max(0, ...meses.flatMap((m) => campos.map((campo) => m[campo])));
  return maior <= 0 ? 1 : maior;
}

/**
 * Escala de um gráfico **empilhado**: o maior total da pilha, não o maior
 * valor isolado. Com a escala do maior valor, dois módulos de 4 e 3 no mesmo
 * mês somariam 7 e o topo seria cortado no teto do quadro.
 */
export function escalaEmpilhada(meses: VolumeMes[], campos: readonly ModuloSerie[]): number {
  const maior = Math.max(0, ...meses.map((m) => campos.reduce((soma, campo) => soma + m[campo], 0)));
  return maior <= 0 ? 1 : maior;
}

/**
 * Caminho `d` de um polígono fechado (série empilhada ou área) em coordenadas
 * de SVG. `largura`/`altura` são do quadro interno; a margem é do componente.
 *
 * Um ponto sem valor é tratado como zero — mas, como a série vem de contagem
 * do servidor, zero aqui é zero de verdade (mês sem registro), e não ausência
 * de dado.
 */
export function caminhoDaSerie(
  valores: number[],
  largura: number,
  altura: number,
  maior: number,
  base = 0,
): string {
  if (valores.length === 0) return '';
  const passo = valores.length > 1 ? largura / (valores.length - 1) : largura;
  const pontos = valores.map((valor, indice) => {
    const x = Number((indice * passo).toFixed(2));
    const proporcao = maior > 0 ? Math.min(1, Math.max(0, valor / maior)) : 0;
    const y = Number((altura - proporcao * (altura - base)).toFixed(2));
    return `${x},${y}`;
  });
  return `M${pontos.join(' L')}`;
}

/**
 * Série empilhada: para cada módulo, o caminho da faixa (topo acumulado +
 * base acumulada invertida). Empilhar é o que mostra "quanto de trabalho no
 * total" sem esconder de onde ele veio — a área da faixa é o volume do módulo.
 */
export function faixasEmpilhadas(
  meses: VolumeMes[],
  campos: readonly ModuloSerie[],
  largura: number,
  altura: number,
): { campo: ModuloSerie; area: string; topo: string }[] {
  const maior = escalaEmpilhada(meses, campos);
  const acumulado = new Array(meses.length).fill(0) as number[];
  return campos.map((campo) => {
    const inferior = [...acumulado];
    meses.forEach((mes, indice) => { acumulado[indice] += mes[campo]; });
    const topo = caminhoDaSerie(acumulado, largura, altura, maior);
    const pontosBase = caminhoDaSerie(inferior, largura, altura, maior)
      .replace(/^M/, '')
      .split(' ')
      .map((par) => par.split(','))
      .reverse()
      .map((par) => par.join(','));
    // O primeiro ponto da base emenda no "L" que já fecha o topo: L100,50 0,50
    const area = `${topo} L${pontosBase.join(' ')} Z`.replace(' LL', ' L');
    return { campo, topo, area };
  });
}

export type RankingFiscal = {
  nome: string;
  registros: number;
  resolvidas: number;
  vistorias: number;
  autos: number;
  valor: number;
  /** Registros ÷ conclusões; `null` quando não há registro. */
  taxaResolucao: number | null;
};

/**
 * Ranking dos fiscais no mês escolhido, já somado por nome.
 *
 * O banco devolve o ranking por mês; a tela mostra **um mês por vez** para
 * responder "como está indo agora" sem perder a comparação mês a mês, que
 * fica no gráfico.
 */
export function rankingDoMes(dados: SerieMensal | null | undefined, mes: string): RankingFiscal[] {
  const linhas = (dados?.fiscais ?? []).filter((f) => f.mes === mes);
  const porNome = new Map<string, RankingFiscal>();
  for (const linha of linhas) {
    const atual = porNome.get(linha.nome) ?? {
      nome: linha.nome, registros: 0, resolvidas: 0, vistorias: 0, autos: 0, valor: 0, taxaResolucao: null,
    };
    atual.registros += linha.registros;
    atual.resolvidas += linha.resolvidas;
    atual.vistorias += linha.vistorias;
    atual.autos += linha.autos;
    atual.valor += Number(linha.valor) || 0;
    porNome.set(linha.nome, atual);
  }
  return [...porNome.values()]
    .map((f) => ({
      ...f,
      taxaResolucao: f.registros > 0 ? Math.round((f.resolvidas / f.registros) * 100) : null,
    }))
    .sort((a, b) => b.registros - a.registros || b.resolvidas - a.resolvidas || a.nome.localeCompare(b.nome));
}

/** Série de um fiscal específico (para a linha de tendência do cartão). */
export function serieDoFiscal(dados: SerieMensal | null | undefined, nome: string): (number | null)[] {
  const meses = completarSerie(dados);
  return meses.map((m) => {
    const linhas = (dados?.fiscais ?? []).filter((f) => f.mes === m.mes && f.nome === nome);
    if (linhas.length === 0) return null;
    return linhas.reduce((soma, f) => soma + f.registros, 0);
  });
}

/** Formatação brasileira de dinheiro, sem centavos quando for inteiro. */
export function dinheiro(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL',
    minimumFractionDigits: valor % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

/**
 * Largura percentual para barras horizontais. `total` zero devolve 0 — barra
 * cheia num grupo vazio é o erro clássico de gráfico.
 */
export function percentual(valor: number, maior: number): number {
  if (!Number.isFinite(valor) || !Number.isFinite(maior) || maior <= 0 || valor <= 0) return 0;
  // 4 casas: 1 em 6 vira 16,7% na tela, e não 0% por arredondamento.
  return Math.min(100, Number(((valor / maior) * 100).toFixed(4)));
}
