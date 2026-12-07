#!/usr/bin/env node
// ============================================================================
// SIFAU — o reset do zero funciona e o banco volta a instalar?
// ============================================================================
// O script `supabase/RESET_DO_ZERO.sql` é o que apaga TUDO para deixar o app
// como recém-instalado. Um script desses tem duas maneiras de falhar, e as
// duas são caras:
//
//   1. deixar resto — uma tabela órfã, uma função pendurada, uma conta antiga
//      que reaparece no primeiro login. "Do zero" que sobra lixo não é do zero;
//   2. não deixar o banco instalável de novo — aí o dano é irreversível na
//      prática, porque o banco já foi apagado.
//
// Este teste roda o ciclo completo num Postgres em memória:
//   SETUP → RESET → confere que não sobrou nada → SETUP de novo → confere que
//   o schema ficou idêntico ao da primeira instalação.
//
//   node tests/reset-do-zero.mjs
// ============================================================================

import { createDatabase, applyRepoSql } from './harness.mjs';
import { snapshotDb, comparar } from './snapshot.mjs';

const RESET = '\x1b[0m';
const paint = (c, t) => (process.stdout.isTTY === false ? t : `${c}${t}${RESET}`);
const GREEN = '\x1b[32m', RED = '\x1b[31m', DIM = '\x1b[2m', BOLD = '\x1b[1m';

console.log();
console.log(paint(BOLD, 'SIFAU — reset do zero'));
console.log(paint(DIM, 'supabase/RESET_DO_ZERO.sql'));

const db = await createDatabase({ source: 'setup' });

const falhar = async (mensagem, erro) => {
  console.log(paint(RED, `✗ ${mensagem}`));
  if (erro) console.log(`${paint(DIM, 'erro:')} ${erro.message}`);
  await db.close();
  process.exit(1);
};

const antesDoReset = await snapshotDb(db);

// Uma conta de teste, para provar que o reset também limpa `auth.users` e não
// só o schema.
await db.owner(`INSERT INTO auth.users (id, email) VALUES
  ('99999999-9999-4999-8999-999999999999', 'lixo@prefeitura.gov.br')`);

try {
  await applyRepoSql(db, 'supabase/RESET_DO_ZERO.sql');
  console.log(paint(GREEN, '✓ reset aplicado'));
} catch (error) {
  await falhar('o reset não rodou até o fim', error);
}

// --- 1. Não sobrou nada do SIFAU -------------------------------------------
const { rows: resto } = await db.query(`
  SELECT
    (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public') AS tabelas,
    (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public') AS funcoes,
    (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public') AS politicas,
    (SELECT count(*)::int FROM auth.users) AS contas
`);
const depois = resto[0];
if (depois.tabelas !== 0 || depois.funcoes !== 0 || depois.politicas !== 0) {
  await falhar('sobrou objeto no schema public', {
    message: `tabelas=${depois.tabelas} funcoes=${depois.funcoes} politicas=${depois.politicas}`,
  });
}
if (depois.contas !== 0) {
  await falhar('sobrou conta em auth.users', { message: `contas=${depois.contas}` });
}
console.log(paint(GREEN, '✓ nada sobrou: tabelas, funções, políticas e contas zeradas'));

// --- 2. O banco continua instalável ---------------------------------------
try {
  await applyRepoSql(db, 'supabase/SETUP_COMPLETO.sql');
  console.log(paint(GREEN, '✓ SETUP_COMPLETO.sql roda de novo depois do reset'));
} catch (error) {
  await falhar('o banco não voltou a instalar depois do reset', error);
}

const depoisDaReinstalacao = await snapshotDb(db);
const diferencas = comparar(antesDoReset, depoisDaReinstalacao).filter((d) => !d.igual);
if (diferencas.length > 0) {
  console.log(paint(RED, '✗ o schema reinstalado difere do original'));
  for (const d of diferencas) {
    console.log(`  ${d.chave}: ${d.total} no original`);
    for (const item of d.soA.slice(0, 5)) console.log(`    só antes:  ${item}`);
    for (const item of d.soB.slice(0, 5)) console.log(`    só depois: ${item}`);
  }
  await db.close();
  process.exit(1);
}
console.log(paint(GREEN, '✓ o schema reinstalado é idêntico ao original'));

await db.close();
console.log();
console.log(paint(GREEN, 'O reset devolve um banco vazio e instalável.'));
console.log();
