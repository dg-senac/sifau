import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const migrationPath = 'supabase/migrations/20261213000000_notificacoes_mensagens_chat.sql';
const migration = ler(migrationPath);
const semTransacao = (sql) => sql.split('\n').filter((line) => line !== 'BEGIN;' && line !== 'COMMIT;').join('\n').trim();

test('mensagem administrativa cria notificação para o fiscal e evita expor RPC da trigger', () => {
  assert.match(migration, /AFTER INSERT ON public\.admin_messages/);
  assert.match(migration, /WHEN \(NEW\.sender_type = 'admin'\)/);
  assert.match(migration, /INSERT INTO public\.notificacoes \(fiscal_id, ocorrencia_id, tipo, titulo, mensagem\)/);
  assert.match(migration, /NEW\.fiscal_id/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.notify_on_admin_message\(\) FROM PUBLIC, anon, authenticated/);
});

test('migração de notificações do chat está no SETUP e no arquivo transacional do SQL Editor', () => {
  const setup = ler('supabase/SETUP_COMPLETO.sql');
  const funcaoInicio = migration.indexOf('CREATE OR REPLACE FUNCTION public.notify_on_admin_message()');
  const funcaoFim = migration.indexOf('\n\nREVOKE ALL ON FUNCTION public.notify_on_admin_message()', funcaoInicio);
  const triggerInicio = migration.indexOf('DROP TRIGGER IF EXISTS trg_notify_admin_message');
  const blocoDaFuncao = migration.slice(funcaoInicio, funcaoFim);
  const blocoDoTrigger = migration.slice(triggerInicio).trim();
  assert.ok(funcaoInicio >= 0 && funcaoFim > funcaoInicio && setup.includes(blocoDaFuncao));
  assert.ok(triggerInicio >= 0 && setup.includes(blocoDoTrigger));
  const sqlEditor = ler('entrega/SQL_EDITOR_NOTIFICACOES_CHAT.txt');
  assert.ok(sqlEditor.includes(semTransacao(migration)));
  assert.equal((sqlEditor.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sqlEditor.match(/^COMMIT;$/gm) ?? []).length, 1);
});
