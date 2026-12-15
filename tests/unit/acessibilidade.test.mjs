import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAVE_ACESSIBILIDADE, lerPreferenciasAcessibilidade, inicializarAcessibilidade,
  salvarPreferenciasAcessibilidade,
} from '../../src/lib/acessibilidade.ts';

test('preferências de acessibilidade validam valores e recuperam armazenamento inválido', () => {
  assert.deepEqual(lerPreferenciasAcessibilidade(), { tamanhoTexto: 'normal', altoContraste: false });
  assert.deepEqual(lerPreferenciasAcessibilidade({ getItem: () => '{inválido' }), { tamanhoTexto: 'normal', altoContraste: false });
  assert.deepEqual(lerPreferenciasAcessibilidade({ getItem: () => JSON.stringify({ tamanhoTexto: 'grande', altoContraste: true }) }),
    { tamanhoTexto: 'grande', altoContraste: true });
  assert.deepEqual(lerPreferenciasAcessibilidade({ getItem: () => JSON.stringify({ tamanhoTexto: 'gigante', altoContraste: 1 }) }),
    { tamanhoTexto: 'normal', altoContraste: false });
});

test('inicializa e salva preferências aplicando-as à página mesmo sem persistência', () => {
  const anteriorDoc = globalThis.document;
  const anteriorWindow = globalThis.window;
  let salvo = JSON.stringify({ tamanhoTexto: 'grande', altoContraste: true });
  let eventos = 0;
  globalThis.document = { documentElement: { dataset: {} } };
  globalThis.window = {
    localStorage: {
      getItem: (chave) => { assert.equal(chave, CHAVE_ACESSIBILIDADE); return salvo; },
      setItem: (chave, valor) => { assert.equal(chave, CHAVE_ACESSIBILIDADE); salvo = valor; },
    },
    dispatchEvent: () => { eventos++; },
  };
  try {
    assert.deepEqual(inicializarAcessibilidade(), { tamanhoTexto: 'grande', altoContraste: true });
    assert.equal(document.documentElement.dataset.tamanhoTexto, 'grande');
    assert.equal(document.documentElement.dataset.altoContraste, 'sim');
    salvarPreferenciasAcessibilidade({ tamanhoTexto: 'normal', altoContraste: false });
    assert.deepEqual(JSON.parse(salvo), { tamanhoTexto: 'normal', altoContraste: false });
    assert.equal(document.documentElement.dataset.tamanhoTexto, 'normal');
    assert.equal(document.documentElement.dataset.altoContraste, 'nao');
    assert.equal(eventos, 1);
    window.localStorage.setItem = () => { throw new Error('bloqueado'); };
    assert.doesNotThrow(() => salvarPreferenciasAcessibilidade({ tamanhoTexto: 'grande', altoContraste: false }));
    assert.equal(document.documentElement.dataset.tamanhoTexto, 'grande');
    assert.equal(eventos, 2);
  } finally {
    if (anteriorDoc === undefined) delete globalThis.document; else globalThis.document = anteriorDoc;
    if (anteriorWindow === undefined) delete globalThis.window; else globalThis.window = anteriorWindow;
  }
});
