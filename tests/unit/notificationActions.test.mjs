import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const migrationPath = 'supabase/migrations/20261215000000_notification_actions_and_chat_read.sql';
const migration = ler(migrationPath);
const semTransacao = (sql) => sql.split('\n').filter((line) => line !== 'BEGIN;' && line !== 'COMMIT;').join('\n').trim();

test('excluir uma notificação apaga somente a linha própria e não mensagens', () => {
  assert.match(migration, /CREATE POLICY notifications_delete_own[\s\S]*?FOR DELETE TO authenticated[\s\S]*?fiscal_id = auth\.uid\(\)[\s\S]*?public\.is_active_fiscal\(\)/);
  assert.match(migration, /GRANT DELETE ON public\.notificacoes TO authenticated/);
  assert.doesNotMatch(migration, /DELETE FROM public\.admin_messages/);
});

test('notificações do chat apontam para a mensagem exata para sincronizar a leitura', () => {
  assert.match(migration, /admin_message_id uuid[\s\S]*?REFERENCES public\.admin_messages\(id\) ON DELETE SET NULL/);
  assert.match(migration, /INSERT INTO public\.notificacoes[\s\S]*?NEW\.id/);
  const screen = ler('src/screens/NotificationsScreen.tsx');
  assert.match(screen, /\.update\(\{ read_at: readAt \}\)\.eq\('id', item\.admin_message_id\)/);
});

test('migração de ações está no setup e na entrega transacional do SQL Editor', () => {
  assert.ok(ler('supabase/SETUP_COMPLETO.sql').includes(migration.trim()));
  const sqlEditor = ler('entrega/SQL_EDITOR_NOTIFICACOES_CHAT.txt');
  assert.ok(sqlEditor.includes(semTransacao(migration)));
  assert.equal((sqlEditor.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sqlEditor.match(/^COMMIT;$/gm) ?? []).length, 1);
});

test('início lista apenas resoluções recentes com o fiscal identificado e Mais não duplica notificações', () => {
  const home = ler('src/screens/HomeScreen.tsx');
  assert.match(home, /\.eq\('status_novo', 'Resolvida'\)\.gte\('created_at', desde\)/);
  assert.match(home, /get_recent_resolution_fiscals/);
  assert.match(home, /Resolvida por \$\{item\.resolvedBy\}/);
  assert.doesNotMatch(ler('src/screens/MoreScreen.tsx'), /id: 'notifications'/);
});
