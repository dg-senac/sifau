export type RecorteQuadrado = { x: number; y: number; tamanho: number; escala: number; larguraExibida: number; alturaExibida: number; deslocamentoX: number; deslocamentoY: number };

/** Calcula um recorte quadrado dentro da imagem, mantendo a moldura sempre coberta. */
export function calcularRecorteQuadrado(
  larguraOriginal: number,
  alturaOriginal: number,
  tamanhoMoldura: number,
  zoom: number,
  deslocamentoX: number,
  deslocamentoY: number,
): RecorteQuadrado {
  if (![larguraOriginal, alturaOriginal, tamanhoMoldura, zoom, deslocamentoX, deslocamentoY].every(Number.isFinite)
    || larguraOriginal <= 0 || alturaOriginal <= 0 || tamanhoMoldura <= 0 || zoom < 1) {
    throw new Error('Dimensões inválidas para recortar a foto.');
  }

  const escala = Math.max(tamanhoMoldura / larguraOriginal, tamanhoMoldura / alturaOriginal) * zoom;
  const larguraExibida = larguraOriginal * escala;
  const alturaExibida = alturaOriginal * escala;
  const maxX = Math.max(0, (larguraExibida - tamanhoMoldura) / 2);
  const maxY = Math.max(0, (alturaExibida - tamanhoMoldura) / 2);
  const offsetX = Math.min(maxX, Math.max(-maxX, deslocamentoX));
  const offsetY = Math.min(maxY, Math.max(-maxY, deslocamentoY));
  const tamanho = tamanhoMoldura / escala;
  const limitarOrigem = (valor: number, limite: number) => {
    const restrito = Math.min(limite, Math.max(0, valor));
    return Math.abs(restrito) < 1e-8 ? 0 : Math.abs(restrito - limite) < 1e-8 ? limite : restrito;
  };
  const x = limitarOrigem(larguraOriginal / 2 - offsetX / escala - tamanho / 2, larguraOriginal - tamanho);
  const y = limitarOrigem(alturaOriginal / 2 - offsetY / escala - tamanho / 2, alturaOriginal - tamanho);

  return {
    x, y, tamanho, escala, larguraExibida, alturaExibida,
    deslocamentoX: offsetX, deslocamentoY: offsetY,
  };
}
