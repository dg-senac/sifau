// ============================================================================
// Suíte 2 — Administração
// ============================================================================
// Cobre o caminho de onboarding do administrador (o ponto mais frágil hoje,
// por causa do defeito B2) e o controle de quem pode aprovar quem.
// ============================================================================

import { IDS, EMAILS, seedScenario, createOccurrence } from '../fixtures.mjs';

export default {
  name: 'administração',

  async run(t) {
    const db = t.db;

    // Este cenário NÃO usa o contorno do B2, porque o próprio comportamento do
    // bootstrap é o objeto do teste.
    await seedScenario(db, { approve: [] });

    await t.test('bootstrap_admin registra o administrador', async () => {
      const { rows } = await db.owner(
        `SELECT email, nome FROM public.administradores WHERE id = $1`, [IDS.admin]);
      t.eq(rows.length, 1, 'registros administrativos');
      t.eq(rows[0].email, EMAILS.admin, 'e-mail do administrador');
    });

    await t.test('bootstrap_admin falha para e-mail inexistente', async () => {
      await t.denies(
        () => db.owner(`SELECT public.bootstrap_admin($1, $2)`, ['naoexiste@prefeitura.gov.br', 'X']),
        'bootstrap_admin com e-mail inexistente',
      );
    });

    await t.test('is_admin() é verdadeiro para o administrador', async () => {
      await db.as(IDS.admin, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT public.is_admin() AS v`);
        t.eq(rows[0].v, true, 'is_admin()');
      });
    });

    await t.test('is_admin() é falso para um fiscal comum', async () => {
      await db.as(IDS.active, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT public.is_admin() AS v`);
        t.eq(rows[0].v, false, 'is_admin()');
      });
    });

    await t.test('bootstrap_admin não é executável pelas roles de API', async () => {
      await db.as(IDS.admin, 'authenticated', async () => {
        await t.denies(
          () => db.query(`SELECT public.bootstrap_admin($1, $2)`, [EMAILS.admin, 'X']),
          'bootstrap_admin como usuário autenticado',
        );
      });
    });

    await t.test('bootstrap_admin ativa o perfil fiscal do administrador', async () => {
      // Defeito B2 (corrigido): sem a ativação, o administrador fica com
      // is_active_fiscal() = false, o que quebra toda operação que dependa
      // dessa função — inclusive a criação de ocorrências.
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.admin]);
      t.eq(rows[0].ativo, true, 'perfil fiscal do administrador');
    });

    await t.test('administrador consegue registrar uma ocorrência', async () => {
      // Consequência direta do B2: a política occurrences_insert_self exige
      // is_active_fiscal(). Antes da correção, o banco recusava o insert do
      // administrador com "new row violates row-level security policy".
      await db.as(IDS.admin, 'authenticated', async () => {
        await db.query(
          `INSERT INTO public.ocorrencias
             (fiscal_registrou, categoria, subcategoria, descricao, urgencia, bairro, endereco, sla_deadline)
           VALUES ($1, 'Buraco na via', 'Asfalto',
                   'Registro feito pelo administrador para validar a política de insert.', 'Média',
                   'Centro', 'Rua do Administrador, 10', now() + interval '72 hours')`,
          [IDS.admin],
        );
      });
    });

    await t.test('administrador reativa uma conta suspensa pelo RPC do painel', async () => {
      await db.as(IDS.admin, 'authenticated', async () => {
        await db.query(`SELECT public.set_fiscal_active($1, true)`, [IDS.suspended]);
      });
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.suspended]);
      t.eq(rows[0].ativo, true, 'conta reativada');
    });

    await t.test('conta administradora não entra na lista de fiscais nem pode ser suspensa ou banida', async () => {
      const { rows: diretorio } = await db.as(IDS.admin, 'authenticated', () =>
        db.query('SELECT id FROM public.get_fiscal_directory()'));
      t.eq(diretorio.some((linha) => linha.id === IDS.admin), false, 'administrador excluído do diretório');
      await db.as(IDS.admin, 'authenticated', async () => {
        await t.denies(() => db.query('SELECT public.set_fiscal_active($1, false)', [IDS.admin]), 'suspender conta administrativa');
        await t.denies(() => db.query(`INSERT INTO public.banned_users(id,fiscal_id,banned_by,reason,ban_type)
          VALUES ($1,$1,$1,'Tentativa de banir a própria administração','permanent')`, [IDS.admin]), 'banir conta administrativa');
        await t.denies(() => db.query(`INSERT INTO public.banned_users(id,fiscal_id,banned_by,reason,ban_type)
          VALUES ($1,NULL,$1,'Tentativa de banir admin sem vínculo fiscal','permanent')`, [IDS.admin]), 'banir admin sem informar fiscal_id');
        await t.denies(() => db.query(`INSERT INTO public.admin_messages(admin_id,fiscal_id,sender_type,message)
          VALUES ($1,$1,'admin','Mensagem para a própria conta')`, [IDS.admin]), 'enviar mensagem para a própria conta administrativa');
      });
      t.eq((await db.owner('SELECT ativo FROM public.fiscais WHERE id=$1', [IDS.admin])).rows[0].ativo, true);
    });

    await t.test('reativação registra a ação em admin_logs', async () => {
      const { rows } = await db.owner(
        `SELECT action, target_id FROM public.admin_logs WHERE target_id = $1
         ORDER BY created_at DESC`, [IDS.suspended]);
      t.ok(rows.length >= 1, 'registro de auditoria administrativa');
      t.eq(rows[0].action, 'ACTIVATE_FISCAL', 'ação registrada');
    });

    await t.test('fiscal comum não suspende nem reativa ninguém', async () => {
      // Suspende o alvo pelo caminho legítimo antes de testar: `IDS.other` já
      // entra ativo (o trigger não cria mais conta pendente).
      await db.as(IDS.admin, 'authenticated', async () => {
        await db.query(`SELECT public.set_fiscal_active($1, false)`, [IDS.other]);
      });

      await db.as(IDS.active, 'authenticated', async () => {
        await t.denies(
          () => db.query(`SELECT public.set_fiscal_active($1, true)`, [IDS.other]),
          'set_fiscal_active por fiscal comum',
        );
      });
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.other]);
      t.eq(rows[0].ativo, false, 'alvo permanece suspenso');
    });

    await t.test('atribuição e redistribuição desativadas inclusive para administradores', async () => {
      const id = await createOccurrence(db, IDS.active);
      for (const ator of [IDS.admin, IDS.active, IDS.suspended, IDS.other]) {
        await db.as(ator, 'authenticated', async () => {
          await t.denies(() => db.query('SELECT public.assign_occurrence($1,$2)', [id, IDS.other]));
          await t.denies(() => db.query('SELECT public.redistribute_occurrence($1,$2)', [id, IDS.other]));
        });
      }
      const { rows } = await db.owner('SELECT fiscal_registrou,fiscal_designado,status FROM public.ocorrencias WHERE id=$1',[id]);
      t.eq(rows[0], { fiscal_registrou: IDS.active, fiscal_designado: null, status: 'Aberta' });
    });

    await t.test('diretório de fiscais compartilha o caminho do retrato sem expor dados sensíveis', async () => {
      const caminho = `${IDS.active}/perfil/foto-perfil.jpg`;
      await db.owner('UPDATE public.fiscais SET foto_perfil=$1 WHERE id=$2', [caminho, IDS.active]);
      await db.as(IDS.active, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT * FROM public.get_fiscal_directory()`);
        t.ok(rows.length >= 1, 'diretório retornou registros');
        const columns = Object.keys(rows[0]);
        t.ok(columns.includes('nome'), 'diretório inclui o nome');
        t.ok(columns.includes('foto_perfil'), 'diretório inclui o caminho do retrato');
        t.eq(rows.find((linha) => linha.id === IDS.active)?.foto_perfil, caminho, 'caminho visível para a equipe');
        // O e-mail agora faz parte do contrato — mas só chega ao administrador
        // (o RPC filtra as colunas por `is_admin()`), e o valor vem nulo para
        // os demais. É o que permite o painel mostrar a conta inteira.
        t.ok(rows.every((linha) => linha.email === null), 'diretório NÃO entrega e-mail ao fiscal comum');
        t.ok(!columns.includes('telefone'), 'diretório NÃO inclui telefone');
      });
    });

    await t.test('administrador recebe e-mail, data de criação e último registro no diretório', async () => {
      await createOccurrence(db, IDS.active);
      const { rows } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT * FROM public.get_fiscal_directory()`));
      const doAtivo = rows.find((linha) => linha.id === IDS.active);
      t.ok(doAtivo, 'administrador vê a equipe inteira');
      t.eq(doAtivo.email, 'ativo@prefeitura.gov.br', 'e-mail visível ao administrador');
      t.ok(doAtivo.created_at instanceof Date || typeof doAtivo.created_at === 'string', 'data de criação presente');
      t.ok(doAtivo.last_seen, 'último registro calculado a partir do trabalho do fiscal');
    });
  },
};
