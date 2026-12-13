import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularRecorteQuadrado } from '../../src/lib/fotoPerfil.ts';

test('recorte paisagem mantém o quadrado dentro da imagem e permite escolher as laterais', () => {
  const centro = calcularRecorteQuadrado(1600, 900, 256, 1, 0, 0);
  assert.equal(centro.tamanho, 900);
  assert.equal(centro.y, 0);
  assert.equal(centro.x, 350);

  const esquerda = calcularRecorteQuadrado(1600, 900, 256, 1, 10_000, 0);
  const direita = calcularRecorteQuadrado(1600, 900, 256, 1, -10_000, 0);
  assert.equal(esquerda.x, 0);
  assert.equal(direita.x, 700);
});

test('zoom reduz o recorte sem sair dos limites e aceita foto em retrato', () => {
  const aproximado = calcularRecorteQuadrado(1000, 1000, 256, 2, 0, 0);
  assert.equal(aproximado.tamanho, 500);
  assert.equal(aproximado.x, 250);
  assert.equal(aproximado.y, 250);

  const retratoTopo = calcularRecorteQuadrado(900, 1600, 256, 1, 0, 10_000);
  const retratoBase = calcularRecorteQuadrado(900, 1600, 256, 1, 0, -10_000);
  assert.equal(retratoTopo.tamanho, 900);
  assert.equal(retratoTopo.x, 0);
  assert.equal(retratoTopo.y, 0);
  assert.equal(retratoBase.y, 700);
});

test('dimensões inválidas são recusadas', () => {
  assert.throws(() => calcularRecorteQuadrado(0, 120, 256, 1, 0, 0), /Dimensões inválidas/);
  assert.throws(() => calcularRecorteQuadrado(120, 120, 256, 0.5, 0, 0), /Dimensões inválidas/);
  assert.throws(() => calcularRecorteQuadrado(120, 120, 256, 1, Number.NaN, 0), /Dimensões inválidas/);
  assert.throws(() => calcularRecorteQuadrado(120, 120, 256, 1, 0, Number.POSITIVE_INFINITY), /Dimensões inválidas/);
});
