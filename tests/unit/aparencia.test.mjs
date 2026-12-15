import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tela = readFileSync(new URL('../../src/screens/AppearanceScreen.tsx', import.meta.url), 'utf8');
const perfil = readFileSync(new URL('../../src/screens/ProfileScreen.tsx', import.meta.url), 'utf8');
const seletorFoto = readFileSync(new URL('../../src/components/PhotoSourceDialog.tsx', import.meta.url), 'utf8');
const rotas = readFileSync(new URL('../../src/lib/useHashRoute.ts', import.meta.url), 'utf8');

test('Aparência permite escolher e indicar o tema ativo usando a preferência global', () => {
  assert.match(tela, /trocarTema\('claro'\)/);
  assert.match(tela, /trocarTema\('escuro'\)/);
  assert.match(tela, /aria-pressed=\{tema === 'claro'\}/);
  assert.match(tela, /aria-pressed=\{tema === 'escuro'\}/);
  assert.match(tela, /Tema de Cores/);
  assert.match(tela, /Tamanho do texto/);
  assert.match(tela, /Alto contraste/);
  assert.match(tela, /salvarPreferenciasAcessibilidade/);
});

test('notificações ficam em um único lugar no perfil; aparência mantém acessibilidade e links legais', () => {
  assert.doesNotMatch(tela, /Notificações/);
  assert.match(perfil, /<h2>Notificações<\/h2>/);
  assert.match(tela, /href="#\/privacidade"/);
  assert.match(tela, /Temporariamente indisponível/);
  assert.match(rotas, /'appearance'/);
});

test('troca de foto oferece galeria e câmera frontal antes do recorte circular já existente', () => {
  assert.match(perfil, /<PhotoSourceDialog/);
  assert.match(perfil, /<ProfilePhotoCropper/);
  assert.match(perfil, /capture="user"/);
  assert.match(seletorFoto, /Escolher Foto/);
  assert.match(seletorFoto, /Tirar Selfie/);
  assert.match(seletorFoto, /role="dialog"/);
});
