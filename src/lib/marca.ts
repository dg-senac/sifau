// ============================================================================
// SIFAU — A marca, em código
// ============================================================================
// Aqui ficam a geometria e as cores da marca. Duas coisas dependem deste
// arquivo, e é isso que impede a marca de se dividir em duas versões:
//
//   1. os componentes do aplicativo (`src/components/Logo.tsx`);
//   2. os arquivos soltos de `public/` (`npm run marca:gerar`), que são o que a
//      landing page, o splash e a impressão vão usar.
//
// Um teste (`npm run test:marca`) confere que os arquivos em `public/` são
// exatamente o que este módulo gera. Sem ele, alguém ajustaria o arquivo solto
// e a marca do app ficaria diferente da marca do site.
//
// **Sobre a tipografia:** o texto da marca é texto de verdade, com a fonte que o
// aplicativo já carrega (`src/fonts.ts`). Isso mantém o alinhamento ótico
// perfeito dentro do app. Em arquivo solto, a fonte vem do sistema de quem
// abrir — por isso, antes de mandar a marca para impressão ou para um designer,
// converta o texto SIFAU em curvas (Inkscape: *Caminho → Objeto para
// caminho*). Está anotado em `PROMPTS_LOGO.md`.
// ============================================================================

export const TAGLINE = 'Fiscalização urbana inteligente';

export const FAMILIA_TITULO = "'Space Grotesk', 'DM Sans', system-ui, sans-serif";
export const FAMILIA_TEXTO = "'DM Sans', system-ui, sans-serif";

/** Cores da marca — as mesmas que o aplicativo já usa nas telas. */
export const CORES = {
  azulProfundo: '#0d428b', // título SIFAU, cabeçalho
  azulVivo: '#1569db', // início do gradiente
  azulNoite: '#07357d', // fim do gradiente
  tintaClara: '#e7f0ff',
  cinzaAzulado: '#7890ae',
  preto: '#000000',
} as const;

// ---------------------------------------------------------------------------
// Geometria
// ---------------------------------------------------------------------------
// A marca usa um marcador de localização simples, com uma confirmação central:
// localização urbana + vistoria verificada. O desenho foi reduzido para ser
// reconhecível no cabeçalho, no favicon e no atalho instalado.

/** Contorno do marcador, em uma caixa de 64 × 64. */
export const MARCADOR =
  'M32 5.8c-13.1 0-22.7 9.5-22.7 22.2 0 14.1 15.7 30.1 20.5 34.4 1.3 1.2 3.1 1.2 4.4 0 4.8-4.3 20.5-20.3 20.5-34.4C54.7 15.3 45.1 5.8 32 5.8Z';

/** Confirmação de vistoria, no centro do marcador. */
export const CONFIRMACAO = 'M21.2 31.6 28.6 38.8 43.7 23.4';

/** Escala única: o marcador precisa caber também no recorte circular de atalhos. */
export const ESCALA_NO_ICONE = 0.82;

/** Limites visuais do marcador para centrar o símbolo em qualquer moldura. */
export const LIMITES_DO_MARCADOR = { minX: 9.3, maxX: 54.7, minY: 5.8, maxY: 63.6 } as const;

export type Forma =
  | {
      tipo: 'caminho';
      d: string;
      preenchimento: 'gradiente' | 'branco' | 'preto' | 'nenhum';
      corDoContorno?: 'branco';
      larguraDoContorno?: number;
      opacidade?: number;
      recorte?: boolean;
    }
  | { tipo: 'circulo'; cx: number; cy: number; r: number; preenchimento: 'branco' | 'preto' };

/** Marcador preenchido, confirmação branca. */
export function desenhoDoMarcador(): Forma[] {
  return [
    { tipo: 'caminho', d: MARCADOR, preenchimento: 'gradiente' },
    { tipo: 'caminho', d: CONFIRMACAO, preenchimento: 'nenhum', corDoContorno: 'branco', larguraDoContorno: 5.2 },
  ];
}

/** Versão de uma cor só para documentos e carimbo. */
export function desenhoMonocromatico(): Forma[] {
  return [
    { tipo: 'caminho', d: MARCADOR, preenchimento: 'preto' },
    { tipo: 'caminho', d: CONFIRMACAO, preenchimento: 'nenhum', corDoContorno: 'branco', larguraDoContorno: 5.2 },
  ];
}

/** Ícone do atalho: contorno do marcador e confirmação brancos sobre azul. */
export function desenhoDoIcone(): Forma[] {
  return [
    { tipo: 'caminho', d: MARCADOR, preenchimento: 'nenhum', corDoContorno: 'branco', larguraDoContorno: 4.6 },
    { tipo: 'caminho', d: CONFIRMACAO, preenchimento: 'nenhum', corDoContorno: 'branco', larguraDoContorno: 4.6 },
  ];
}

// ---------------------------------------------------------------------------
// Montagem dos arquivos (.svg)
// ---------------------------------------------------------------------------

function gradiente(id: string): string {
  // `userSpaceOnUse` de propósito: o mesmo gradiente precisa cair igual no
  // marcador, na tela de fundo e nos vazados — se cada elemento calculasse o
  // próprio gradiente, os vazados ficariam desalinhados do fundo.
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="64" y2="64">
    <stop offset="0" stop-color="${CORES.azulVivo}"/>
    <stop offset="1" stop-color="${CORES.azulNoite}"/>
  </linearGradient>`;
}

/**
 * Desenha uma lista de formas como texto de SVG.
 *
 * O `transformar` é para os desenhos que aparecem dentro de outro desenho — o
 * marcador pequeno que vive dentro do ícone quadrado do aplicativo.
 */
function formasParaSvg(
  formas: Forma[],
  { idGradiente, idRecorte, transformar }: { idGradiente?: string; idRecorte?: string; transformar?: string },
): string {
  const corpo = formas
    .map((forma) => {
      if (forma.tipo === 'circulo') {
        const cor = forma.preenchimento === 'preto' ? CORES.preto : '#fff';
        return `<circle cx="${forma.cx}" cy="${forma.cy}" r="${forma.r}" fill="${cor}"/>`;
      }
      const preenchimento =
        forma.preenchimento === 'gradiente'
          ? `url(#${idGradiente})`
          : forma.preenchimento === 'preto'
            ? CORES.preto
            : forma.preenchimento === 'branco'
              ? '#fff'
              : 'none';
      const contorno = forma.corDoContorno === 'branco' ? ' stroke="#fff"' : '';
      const largura = forma.larguraDoContorno ? ` stroke-width="${forma.larguraDoContorno}"` : '';
      const opacidade = forma.opacidade !== undefined ? ` opacity="${forma.opacidade}"` : '';
      return `<path d="${forma.d}" fill="${preenchimento}"${contorno}${largura}${opacidade}${
        forma.corDoContorno ? ' stroke-linecap="round" stroke-linejoin="round"' : ''
      }/>`;
    })
    .join('\n    ');

  const recortadas = formas.some((forma) => forma.tipo === 'caminho' && forma.recorte);
  const grupos = recortadas
    ? `\n  <g clip-path="url(#${idRecorte})">\n    ${corpo}\n  </g>`
    : `\n  ${corpo}`;

  const definicoes =
    idGradiente && idRecorte
      ? `<defs>\n    ${gradiente(idGradiente)}\n    <clipPath id="${idRecorte}"><path d="${MARCADOR}"/></clipPath>\n  </defs>`
      : idGradiente
        ? `<defs>${gradiente(idGradiente)}</defs>`
        : '';

  const interno = `${definicoes}${grupos}`.trim();
  return transformar ? `<g transform="${transformar}">\n    ${interno}\n  </g>` : interno;
}

const CABECALHO = 'Gerado por `npm run marca:gerar` — a fonte é src/lib/marca.ts. Não edite este arquivo à mão.';

/** O marcador sozinho — para marcas d'água, botões e espaços estreitos. */
export function svgSimbolo(id = 'sifau'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Símbolo SIFAU">
  <!-- ${CABECALHO} -->
  ${formasParaSvg(desenhoDoMarcador(), { idGradiente: `${id}-grad`, idRecorte: `${id}-recorte` })}
</svg>
`;
}

/** Ícone do aplicativo: o marcador em contorno branco dentro do quadrado azul. */
export function svgIcone({
  id = 'sifau-icone',
  raio = 14,
}: {
  id?: string;
  /** `0` gera o ícone de fundo cheio, sem cantos arredondados (ver abaixo). */
  raio?: number;
} = {}): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="SIFAU">
  <!-- ${CABECALHO} -->
  <defs>${gradiente(`${id}-grad`)}</defs>
  <rect width="64" height="64" rx="${raio}" fill="url(#${id}-grad)"/>
  ${formasParaSvg(desenhoDoIcone(), {
    transformar: `translate(32 32) scale(${ESCALA_NO_ICONE}) translate(-32 -32)`,
  })}
</svg>
`;
}

/**
 * Marca horizontal — símbolo à esquerda, nome à direita.
 * É a versão para espaços largos e baixos (cabeçalho largo, assinatura de
 * e-mail, barra do navegador).
 */
export function svgLogoHorizontal(id = 'sifau-h'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 212 68" role="img" aria-label="SIFAU — ${TAGLINE}">
  <!-- ${CABECALHO} -->
  ${formasParaSvg(desenhoDoMarcador(), {
    idGradiente: `${id}-grad`,
    idRecorte: `${id}-recorte`,
    transformar: 'translate(2 3) scale(0.96875)',
  })}
  <text x="82" y="45" font-family="${FAMILIA_TITULO}" font-size="38" font-weight="700"
    letter-spacing="1.9" textLength="122" lengthAdjust="spacing"
    fill="${CORES.azulProfundo}">SIFAU</text>
</svg>
`;
}

/**
 * Marca vertical — símbolo em cima, nome e frase embaixo.
 * É a versão para telas estreitas e centradas: abertura do aplicativo, splash,
 * primeira dobra da landing page.
 *
 * O `textLength` não é enfeite: fixa a largura do nome e da frase seja qual for
 * a fonte que estiver disponível, para o conjunto não desmontar.
 */
export function svgLogoVertical(id = 'sifau-v'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 210" role="img" aria-label="SIFAU — ${TAGLINE}">
  <!-- ${CABECALHO} -->
  ${formasParaSvg(desenhoDoMarcador(), {
    idGradiente: `${id}-grad`,
    idRecorte: `${id}-recorte`,
    transformar: 'translate(64 4) scale(1.4375)',
  })}
  <text x="110" y="152" text-anchor="middle" font-family="${FAMILIA_TITULO}" font-size="50" font-weight="700"
    letter-spacing="2.5" textLength="158" lengthAdjust="spacing"
    fill="${CORES.azulProfundo}">SIFAU</text>
  <text x="110" y="182" text-anchor="middle" font-family="${FAMILIA_TEXTO}" font-size="11.5"
    letter-spacing="0.4" textLength="176" lengthAdjust="spacing"
    fill="${CORES.cinzaAzulado}">${TAGLINE}</text>
</svg>
`;
}

/**
 * Versão de uma cor só — para o PDF do auto de infração, carimbo, fax, bordado
 * e qualquer lugar onde só existe tinta preta. Sem a malha de ruas e sem
 * gradiente: em uma cor só, a malha viraria cinza.
 */
export function svgLogoMonocromatico(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Símbolo SIFAU">
  <!-- ${CABECALHO} -->
  ${formasParaSvg(desenhoMonocromatico(), {})}
</svg>
`;
}
