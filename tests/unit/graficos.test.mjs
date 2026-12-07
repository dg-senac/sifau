import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  completarSerie, rotuloMes, mesAtual, totaisDoPeriodo, variacaoMes,
  escalaMaxima, escalaEmpilhada, caminhoDaSerie, faixasEmpilhadas, rankingDoMes, serieDoFiscal,
  dinheiro, percentual, MAIORES, MODULOS_SERIE,
} from '../../src/lib/graficos.ts';

const mes = (mesRef, ocorrencias = 0, extras = {}) => ({
  mes: mesRef, ocorrencias, resolvidas: 0, pendentes: 0, escalonadas: 0,
  vistorias: 0, autos: 0, os: 0, ...extras,
});

const serie = (volume, extras = {}) => ({
  meses: volume.length, inicio: volume[0]?.mes ?? '2026-01-01',
  volume, status: [], fiscais: [], fiscais_sem_registro: [], ...extras,
});

test('rótulos de mês não dependem do locale do aparelho', () => {
  assert.equal(rotuloMes('2026-07-01'), 'jul/26');
  assert.equal(rotuloMes('2026-12-01'), 'dez/26');
  assert.equal(rotuloMes('2026-03-01', 'longo'), 'março de 2026');
  // Entrada inesperada volta como veio, em vez de "undefined/NaN".
  assert.equal(rotuloMes('sem-data'), 'sem-data');
});

test('mesAtual usa o fuso de Recife', () => {
  // 01/01/2027 02:00 UTC ainda é 31/12/2026 em Recife (UTC-3).
  assert.equal(mesAtual(new Date('2027-01-01T02:00:00Z')), '2026-12-01');
  assert.equal(mesAtual(new Date('2027-01-01T04:00:00Z')), '2027-01-01');
});

test('completarSerie gera todos os meses mesmo com resposta incompleta', () => {
  const meses = completarSerie(serie([mes('2026-11-01', 2), mes('2026-12-01', 5)]));
  assert.deepEqual(meses.map((m) => m.mes), ['2026-11-01', '2026-12-01']);
  // Resposta que só trouxe um mês: o outro aparece zerado, não sumido.
  const parcial = completarSerie({
    ...serie([mes('2026-12-01', 5)]), meses: 2, inicio: '2026-11-01',
  });
  assert.deepEqual(parcial.map((m) => m.ocorrencias), [0, 5]);
  // Sem dados não inventa meses.
  assert.deepEqual(completarSerie(null), []);
  assert.deepEqual(completarSerie({ meses: 3, inicio: '2026-10-01', volume: [] }).map((m) => m.mes),
    ['2026-10-01', '2026-11-01', '2026-12-01']);
});

test('totais somam o período e não convertem ausência em zero', () => {
  const dados = serie(
    [mes('2026-11-01', 4, { resolvidas: 3, vistorias: 2, autos: 1, os: 1 }), mes('2026-12-01', 6, { resolvidas: 3, vistorias: 1, autos: 2, os: 2 })],
    { fiscais: [{ mes: '2026-12-01', nome: 'Ana', registros: 6, resolvidas: 3, vistorias: 1, autos: 2, valor: 1500.5 }] },
  );
  const totais = totaisDoPeriodo(dados);
  assert.equal(totais.registros, 10);
  assert.equal(totais.resolvidas, 6);
  assert.equal(totais.vistorias, 3);
  assert.equal(totais.autos, 3);
  assert.equal(totais.os, 3);
  assert.equal(totais.valor, 1500.5);
  assert.equal(totais.taxaResolucao, 60);
  // Sem registro, a taxa é desconhecida — nunca "0%".
  assert.equal(totaisDoPeriodo(serie([mes('2026-12-01', 0)])).taxaResolucao, null);
});

test('variação compara com o mês anterior sem divisão por zero', () => {
  assert.equal(variacaoMes([mes('2026-11-01', 10), mes('2026-12-01', 15)]), 50);
  assert.equal(variacaoMes([mes('2026-11-01', 10), mes('2026-12-01', 5)]), -50);
  // Mês anterior vazio: a alta é total (100%), a queda inexistente (nula).
  assert.equal(variacaoMes([mes('2026-11-01', 0), mes('2026-12-01', 4)]), 100);
  assert.equal(variacaoMes([mes('2026-11-01', 0), mes('2026-12-01', 0)]), null);
  assert.equal(variacaoMes([mes('2026-12-01', 4)]), null);
});

test('escala nunca é zero e caminho respeita os limites do quadro', () => {
  assert.equal(escalaMaxima([mes('2026-12-01', 0)], ['ocorrencias']), 1);
  const maximo = escalaMaxima([mes('2026-12-01', 7, { vistorias: 3 })], ['ocorrencias', 'vistorias']);
  assert.equal(maximo, 7);
  const caminho = caminhoDaSerie([0, 7], 100, 50, 7);
  // Zero encosta na base; o máximo, no topo.
  assert.equal(caminho, 'M0,50 L100,0');
  assert.equal(caminhoDaSerie([], 100, 50, 7), '');
  // Um único ponto vira um ponto, não uma linha inventada.
  assert.equal(caminhoDaSerie([3], 100, 50, 6), 'M0,25');
});

test('faixas empilhadas somam os módulos e fecham a área no chão', () => {
  const meses = [
    mes('2026-11-01', 4, { vistorias: 2, autos: 1 }),
    mes('2026-12-01', 2, { vistorias: 1, autos: 1 }),
  ];
  const faixas = faixasEmpilhadas(meses, ['ocorrencias', 'vistorias', 'autos'], 100, 100);
  assert.deepEqual(faixas.map((f) => f.campo), ['ocorrencias', 'vistorias', 'autos']);
  for (const faixa of faixas) {
    assert.match(faixa.area, /^M0,/);
    assert.ok(faixa.area.endsWith('Z'), 'área sempre fechada');
    assert.ok(!faixa.area.includes('LL'), 'sem comando SVG inválido (LL)');
    assert.ok(!/NaN|Infinity/.test(faixa.area), 'sem coordenada inválida');
  }
  // A faixa de cima acumula tudo e a escala é o total da pilha (7 no pior
  // mês), então o topo do primeiro mês encosta no teto: 7 de 7.
  assert.equal(faixas[2].topo, 'M0,0 L100,42.86');
  assert.equal(escalaEmpilhada(meses, ['ocorrencias', 'vistorias', 'autos']), 7);
  // Regressão: com a escala do maior valor isolado (4), a pilha estourava e o
  // topo era cortado no teto do quadro.
  const estouro = faixasEmpilhadas([mes('2026-12-01', 4, { vistorias: 4 })], ['ocorrencias', 'vistorias'], 100, 100);
  assert.equal(estouro[1].topo, 'M0,0', 'topo da pilha cheia fica no teto, sem ultrapassar');
});

test('ranking do mês ordena por registros e calcula a taxa de conclusão', () => {
  const dados = serie([mes('2026-12-01', 9)], {
    fiscais: [
      { mes: '2026-12-01', nome: 'Bia', registros: 4, resolvidas: 1, vistorias: 0, autos: 0, valor: 0 },
      { mes: '2026-12-01', nome: 'Ana', registros: 5, resolvidas: 4, vistorias: 2, autos: 1, valor: 500 },
      { mes: '2026-11-01', nome: 'Caio', registros: 99, resolvidas: 99, vistorias: 0, autos: 0, valor: 0 },
    ],
  });
  const ranking = rankingDoMes(dados, '2026-12-01');
  assert.deepEqual(ranking.map((f) => f.nome), ['Ana', 'Bia']);
  assert.equal(ranking[0].taxaResolucao, 80);
  assert.equal(ranking[1].taxaResolucao, 25);
  assert.equal(ranking[0].valor, 500);
  assert.deepEqual(rankingDoMes(dados, '2026-10-01'), []);
  assert.equal(rankingDoMes(null, '2026-12-01').length, 0);
});

test('mês sem registro do fiscal é vazio (null), não zero', () => {
  const dados = serie([mes('2026-11-01', 2), mes('2026-12-01', 3)], {
    fiscais: [{ mes: '2026-12-01', nome: 'Ana', registros: 3, resolvidas: 1, vistorias: 0, autos: 0, valor: 0 }],
  });
  assert.deepEqual(serieDoFiscal(dados, 'Ana'), [null, 3]);
  assert.deepEqual(serieDoFiscal(dados, 'Ninguém'), [null, null]);
});

test('barras e dinheiro formatam sem estourar', () => {
  assert.equal(percentual(5, 10), 50);
  assert.equal(percentual(1, 6), 16.6667);
  assert.equal(percentual(20, 10), 100, 'largura nunca passa de 100%');
  assert.equal(percentual(3, 0), 0);
  assert.equal(percentual(NaN, 10), 0);
  assert.equal(percentual(-1, 10), 0);
  assert.match(dinheiro(1500), /1\.500/);
  assert.match(dinheiro(0), /R\$\s?0/);
});

test('os módulos da série têm rótulo e chave de cor únicos', () => {
  assert.deepEqual(MODULOS_SERIE.map((m) => m.id), ['ocorrencias', 'vistorias', 'autos', 'os']);
  assert.equal(new Set(Object.values(MAIORES)).size, MODULOS_SERIE.length);
  for (const modulo of MODULOS_SERIE) assert.ok(MAIORES[modulo.id]);
});
