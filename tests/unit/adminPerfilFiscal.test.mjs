import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const perfil = readFileSync(new URL('../../src/screens/admin/FiscalProfileModal.tsx', import.meta.url), 'utf8');
const cartao = readFileSync(new URL('../../src/screens/admin/AdminStats.tsx', import.meta.url), 'utf8');
const telaAdmin = readFileSync(new URL('../../src/screens/AdminScreen.tsx', import.meta.url), 'utf8');

test('perfil administrativo reúne cadastro e histórico operacional sem solicitar colunas de anexos', () => {
  assert.match(cartao, /Ver perfil completo/);
  assert.match(perfil, /Telefone/);
  assert.match(perfil, /Área de atuação/);
  assert.match(perfil, /Bairro \/ região/);
  assert.match(perfil, /ocorrências registradas ou atribuídas/i);
  assert.match(perfil, /Vistorias realizadas/);
  assert.match(perfil, /Ordens de serviço/);
  assert.match(perfil, /Alterações de status registradas/);
  assert.match(perfil, /Documentos enviados/);
  assert.doesNotMatch(perfil, /select\('\*'/);
});

test('perfil dá acesso ao chat e aos controles administrativos existentes', () => {
  assert.match(perfil, /onOpenChat/);
  assert.match(perfil, /onToggleActive/);
  assert.match(perfil, /onBan/);
  assert.match(perfil, /onUnban/);
  assert.match(telaAdmin, /<FiscalProfileModal/);
  assert.match(telaAdmin, /setShowChat\(true\)/);
  assert.match(telaAdmin, /setShowBanModal\(true\)/);
});
