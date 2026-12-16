// ============================================================================
// Suíte 1 — Controle de acesso e RLS
// ============================================================================
// Verifica as propriedades de segurança que o app assume: conta criada pelo
// administrador nasce ativa, conta suspensa não enxerga dado operacional,
// anônimo não acessa nada, e não existe porta lateral de autoativação.
// ============================================================================

import { IDS, seedScenario, createOccurrence, SAMPLE_STORAGE_PATH } from '../fixtures.mjs';

export default {
  name: 'acesso e RLS',

  async run(t) {
    const db = t.db;
    await seedScenario(db);

    // Cenário: uma ocorrência real registrada por um fiscal ativo, para que os
    // testes de leitura tenham dado concreto e não passem por vacuidade.
    const occurrenceId = await createOccurrence(db, IDS.active);

    await t.test('o trigger cria o perfil fiscal já ativo, sem etapa de aprovação', async () => {
      for (const id of [IDS.active, IDS.other, IDS.suspended]) {
        const { rows } = await db.owner(`SELECT ativo, nome FROM public.fiscais WHERE id = $1`, [id]);
        t.eq(rows.length, 1, `perfil fiscal criado pelo trigger (${id.slice(0, 4)})`);
        t.ok(rows[0].nome.length > 0, 'nome preenchido a partir dos metadados');
      }
      // O cenário suspende este de propósito: é o caso de "conta desativada".
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.suspended]);
      t.eq(rows[0].ativo, false, 'suspensão aplicada pelo RPC do painel');

      // E o cadastro deixa rastro: sem aprovação, o log é o que prova a origem.
      const { rows: logs } = await db.owner(
        `SELECT action FROM public.admin_logs WHERE target_id = $1`, [IDS.active]);
      t.ok(logs.some((linha) => linha.action === 'CADASTRO_ATIVADO'), 'log de cadastro ativado');
    });

    await t.test('fiscal suspenso não lê ocorrências', async () => {
      const visible = await db.as(IDS.suspended, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.ocorrencias`)).rows[0].n));
      t.count(visible, 0, 'ocorrências visíveis ao suspenso');
    });

    await t.test('fiscal suspenso não lê os dados dos colegas', async () => {
      const visible = await db.as(IDS.suspended, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.fiscais`)).rows[0].n));
      t.count(visible, 1, 'fiscais visíveis ao suspenso (apenas o próprio)');
    });

    await t.test('fiscal suspenso não lê a trilha de auditoria', async () => {
      // Defeito B1 (corrigido): a política legada `fiscal_select_auditoria`
      // usava `USING (true)` e, por ser permissiva, anulava a política
      // restritiva — a trilha ficava legível para qualquer conta autenticada.
      const visible = await db.as(IDS.suspended, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.auditoria`)).rows[0].n));
      t.count(visible, 0, 'registros de auditoria visíveis ao suspenso');
    });

    await t.test('fiscal suspenso não insere registro na auditoria', async () => {
      await db.as(IDS.suspended, 'authenticated', async () => {
        await t.denies(
          () => db.query(
            `INSERT INTO public.auditoria (ocorrencia_id, status_novo, fiscal_id)
             VALUES ($1, 'Resolvida', $2)`,
            [occurrenceId, IDS.suspended],
          ),
          'inserção de auditoria por usuário suspenso',
        );
      });
    });

    await t.test('fiscal suspenso não consegue reativar a própria conta', async () => {
      // Antes do `GRANT` por coluna, `fiscais_update_self` deixava o próprio
      // usuário gravar `ativo = true` — a suspensão do painel era decorativa.
      await db.as(IDS.suspended, 'authenticated', async () => {
        await t.denies(
          () => db.query(`UPDATE public.fiscais SET ativo = true WHERE id = $1`, [IDS.suspended]),
          'autoativação via UPDATE direto',
        );
      });
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.suspended]);
      t.eq(rows[0].ativo, false, 'perfil continua suspenso após a tentativa');
    });

    await t.test('fiscal ativo lê as ocorrências e o próprio perfil', async () => {
      await db.as(IDS.active, 'authenticated', async () => {
        const occurrences = await db.query(`SELECT count(*) AS n FROM public.ocorrencias`);
        t.count(Number(occurrences.rows[0].n), 1, 'ocorrências visíveis ao ativo');

        const self = await db.query(`SELECT count(*) AS n FROM public.fiscais`);
        t.count(Number(self.rows[0].n), 1, 'fiscais visíveis ao ativo (apenas o próprio)');
      });
    });

    await t.test('fiscal ativo não altera o próprio nível de acesso', async () => {
      await db.as(IDS.active, 'authenticated', async () => {
        await t.denies(
          () => db.query(`UPDATE public.fiscais SET ativo = false, bairro = 'Outro' WHERE id = $1`, [IDS.active]),
          'alteração de coluna não concedida',
        );
        // A coluna concedida pelo app deve continuar funcionando.
        await db.query(`UPDATE public.fiscais SET bairro = $1 WHERE id = $2`, ['Pina', IDS.active]);
      });
    });

    await t.test('anônimo não lê ocorrências nem fiscais', async () => {
      await db.as(null, 'anon', async () => {
        await t.deniedOrEmpty(() => db.query(`SELECT count(*) AS n FROM public.ocorrencias`), 'leitura anônima de ocorrências');
        await t.deniedOrEmpty(() => db.query(`SELECT count(*) AS n FROM public.fiscais`), 'leitura anônima de fiscais');
        await t.deniedOrEmpty(() => db.query(`SELECT count(*) AS n FROM public.auditoria`), 'leitura anônima de auditoria');
      });
    });

    await t.test('anônimo não executa RPC administrativa', async () => {
      await db.as(null, 'anon', async () => {
        await t.denies(
          () => db.query(`SELECT public.set_fiscal_active($1, true)`, [IDS.suspended]),
          'set_fiscal_active como anônimo',
        );
        await t.denies(
          () => db.query(`SELECT public.assign_occurrence($1, $2)`, [occurrenceId, IDS.active]),
          'assign_occurrence como anônimo',
        );
      });
    });

    await t.test('toda tabela em public tem RLS habilitada', async () => {
      const { rows } = await db.owner(`
        SELECT c.relname AS tabela
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
        ORDER BY 1`);
      t.eq(rows.map((r) => r.tabela), [], 'tabelas sem RLS');
    });

    await t.test('nenhuma tabela expõe SELECT incondicional ao usuário autenticado', async () => {
      // Defeito B1 (corrigido), causa raiz: uma política `USING (true)` é
      // permissiva e se soma (OR) às demais, anulando qualquer restrição mais
      // específica na mesma tabela. Este teste impede a reintrodução.
      const { rows } = await db.owner(`
        SELECT tablename || '.' || policyname AS politica
        FROM pg_policies
        WHERE schemaname = 'public' AND cmd = 'SELECT' AND qual = 'true'
        ORDER BY 1`);
      t.eq(rows.map((r) => r.politica), [], 'políticas de SELECT incondicionais');
    });

    await t.test('nenhuma tabela expõe escrita incondicional', async () => {
      const { rows } = await db.owner(`
        SELECT tablename || '.' || policyname || ' [' || cmd || ']' AS politica
        FROM pg_policies
        WHERE schemaname = 'public'
          AND (qual = 'true' OR with_check = 'true')
        ORDER BY 1`);
      t.eq(rows.map((r) => r.politica), [], 'políticas incondicionais de escrita');
    });

    await t.test('fiscal só enxerga as próprias notificações', async () => {
      await db.owner("INSERT INTO public.notificacoes(fiscal_id,ocorrencia_id,titulo,mensagem) VALUES ($1,$2,'Teste','Aviso privado')", [IDS.active, occurrenceId]);

      const own = await db.as(IDS.active, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.notificacoes`)).rows[0].n));
      t.ok(own >= 1, 'fiscal ativo recebeu a própria notificação');

      const other = await db.as(IDS.other, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.notificacoes`)).rows[0].n));
      t.count(other, 0, 'notificações visíveis ao outro fiscal');
    });

    await t.test('fiscal pode apagar apenas o aviso próprio sem apagar a mensagem do chat', async () => {
      const { rows: messages } = await db.owner(
        `INSERT INTO public.admin_messages(admin_id,fiscal_id,sender_type,message,attachments)
         VALUES ($1,$2,'admin','Aviso de teste',ARRAY[]::text[]) RETURNING id`,
        [IDS.admin, IDS.active],
      );
      const messageId = messages[0].id;
      const { rows: notices } = await db.owner(
        `SELECT id FROM public.notificacoes WHERE admin_message_id=$1`, [messageId]);
      t.eq(notices.length, 1, 'gatilho vincula o aviso à mensagem exata');

      const alheioRemovido = await db.as(IDS.other, 'authenticated', async () =>
        (await db.query(`DELETE FROM public.notificacoes WHERE id=$1 RETURNING id`, [notices[0].id])).rows.length);
      t.eq(alheioRemovido, 0, 'outro fiscal não apaga aviso alheio');

      const removed = await db.as(IDS.active, 'authenticated', async () =>
        (await db.query(`DELETE FROM public.notificacoes WHERE id=$1 RETURNING id`, [notices[0].id])).rows.length);
      t.eq(removed, 1, 'dono apaga o próprio aviso');
      const { rows: retained } = await db.owner(`SELECT id FROM public.admin_messages WHERE id=$1`, [messageId]);
      t.eq(retained.length, 1, 'a mensagem da conversa permanece preservada');
    });

    await t.test('fiscal não enxerga a localização dos colegas', async () => {
      await db.as(IDS.active, 'authenticated', async () => {
        await db.query(`SELECT public.record_fiscal_location(-8.12, -34.90, 10, 80)`);
      });
      await db.as(IDS.other, 'authenticated', async () => {
        await db.query(`SELECT public.record_fiscal_location(-8.05, -34.88, 12, 70)`);
      });

      await db.as(IDS.active, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT fiscal_id FROM public.fiscal_location`);
        t.eq(rows.map((r) => r.fiscal_id), [IDS.active], 'localizações visíveis ao fiscal');
      });

      await db.as(IDS.admin, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT count(*) AS n FROM public.fiscal_location`);
        t.ok(Number(rows[0].n) >= 2, 'administrador enxerga todas as localizações');
      });
    });

    await t.test('ocorrência com foto anexada continua restrita ao suspenso', async () => {
      const comFoto = await createOccurrence(db, IDS.active, { fotos: [SAMPLE_STORAGE_PATH] });
      t.ok(comFoto, 'ocorrência com foto gravada');

      const anexadas = await db.owner(
        `SELECT cardinality(fotos) AS n FROM public.ocorrencias WHERE id = $1`, [comFoto]);
      t.count(anexadas.rows[0].n, 1, 'fotos gravadas na ocorrência');

      const visible = await db.as(IDS.suspended, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.ocorrencias`)).rows[0].n));
      t.count(visible, 0, 'ocorrências visíveis ao suspenso (incluindo a que tem foto)');
    });
  },
};
