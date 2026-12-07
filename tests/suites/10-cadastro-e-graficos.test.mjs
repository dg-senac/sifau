// ============================================================================
// Suíte 10 — Cadastro pelo administrador e séries mensais
// ============================================================================
// Cobre o que a mudança de fluxo introduziu:
//   1. só administrador cria conta, e a conta nasce ativa (`admin_create_fiscal`);
//   2. a senha não fica legível e o e-mail duplicado é recusado;
//   3. ninguém consegue se autoativar por UPDATE direto;
//   4. `get_dashboard_monthly()` devolve série por mês, ranking por fiscal e a
//      lista de quem não registrou nada — respeitando a RLS (SECURITY INVOKER).
// ============================================================================

import { IDS, createOccurrence, seedScenario } from '../fixtures.mjs';

const NOVA_CONTA = {
  email: 'nova.fiscal@prefeitura.gov.br',
  nome: 'Nova Fiscal de Teste',
  senha: 'senha-de-teste-2026',
};

export default {
  name: 'cadastro pelo admin e séries mensais',

  async run(t) {
    const db = t.db;
    await seedScenario(db);

    const criar = (dados = {}) => db.as(IDS.admin, 'authenticated', () =>
      db.query(
        `SELECT public.admin_create_fiscal($1, $2, $3, $4, $5, $6) AS id`,
        [
          dados.email ?? NOVA_CONTA.email,
          dados.nome ?? NOVA_CONTA.nome,
          dados.senha ?? NOVA_CONTA.senha,
          dados.telefone ?? '81999990000',
          dados.bairro ?? 'Recife Antigo',
          dados.especialidade ?? 'Posturas',
        ],
      ));

    await t.test('administrador cria conta que já entra ativa', async () => {
      const { rows } = await criar();
      const id = rows[0].id;
      const { rows: perfil } = await db.owner(
        `SELECT nome, email, ativo, bairro FROM public.fiscais WHERE id = $1`, [id]);
      t.eq(perfil.length, 1, 'perfil fiscal criado junto com a conta');
      t.eq(perfil[0].ativo, true, 'conta nasce ativa — sem fila de aprovação');
      t.eq(perfil[0].email, NOVA_CONTA.email, 'e-mail normalizado no perfil');
      t.eq(perfil[0].nome, NOVA_CONTA.nome, 'nome vindo do formulário');

      const { rows: usuario } = await db.owner(
        `SELECT email_confirmed_at IS NOT NULL AS confirmado, encrypted_password
           FROM auth.users WHERE id = $1`, [id]);
      t.eq(usuario[0].confirmado, true, 'e-mail já confirmado (não depende de link)');
      t.ok(!usuario[0].encrypted_password.includes(NOVA_CONTA.senha), 'senha não fica em texto claro');
    });

    await t.test('o cadastro feito pelo administrador entra em admin_logs', async () => {
      const { rows } = await db.owner(
        `SELECT admin_id, action, target_type FROM public.admin_logs
          WHERE action = 'CREATE_FISCAL' ORDER BY created_at DESC LIMIT 1`);
      t.ok(rows.length === 1, 'ação registrada');
      t.eq(rows[0].admin_id, IDS.admin, 'autoria do administrador preservada');
      t.eq(rows[0].target_type, 'fiscal', 'alvo do log');
    });

    await t.test('senha curta e e-mail duplicado são recusados', async () => {
      await db.as(IDS.admin, 'authenticated', async () => {
        await t.denies(
          () => db.query(`SELECT public.admin_create_fiscal($1,$2,$3)`,
            ['curta@prefeitura.gov.br', 'Senha Curta', 'curta123']),
          'senha com menos de 12 caracteres',
        );
        await t.denies(
          () => db.query(`SELECT public.admin_create_fiscal($1,$2,$3)`,
            [NOVA_CONTA.email, 'Outra Pessoa', 'senha-de-teste-2026']),
          'e-mail já cadastrado',
        );
      });
    });

    await t.test('fiscal comum e anônimo não criam conta', async () => {
      for (const ator of [IDS.active, IDS.suspended]) {
        await db.as(ator, 'authenticated', async () => {
          await t.denies(
            () => db.query(`SELECT public.admin_create_fiscal($1,$2,$3)`,
              [`invasor-${ator.slice(0, 4)}@prefeitura.gov.br`, 'Invasor', 'senha-de-teste-2026']),
            'admin_create_fiscal por fiscal comum',
          );
        });
      }
      await db.as(null, 'anon', async () => {
        await t.denies(
          () => db.query(`SELECT public.admin_create_fiscal($1,$2,$3)`,
            ['anon@prefeitura.gov.br', 'Anônimo', 'senha-de-teste-2026']),
          'admin_create_fiscal como anônimo',
        );
      });
    });

    await t.test('conta suspensa não volta a ser ativa por UPDATE direto', async () => {
      await db.as(IDS.suspended, 'authenticated', async () => {
        await t.denies(
          () => db.query(`UPDATE public.fiscais SET ativo = true WHERE id = $1`, [IDS.suspended]),
          'autoativação',
        );
        // As colunas que o app realmente edita continuam liberadas.
        await db.query(`UPDATE public.fiscais SET telefone = $1 WHERE id = $2`,
          ['81888887777', IDS.suspended]);
      });
      const { rows } = await db.owner(`SELECT ativo FROM public.fiscais WHERE id = $1`, [IDS.suspended]);
      t.eq(rows[0].ativo, false, 'conta continua suspensa');
    });

    // --- Séries mensais -----------------------------------------------------

    await t.test('get_dashboard_monthly preenche os meses sem registro com zero', async () => {
      const { rows } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT public.get_dashboard_monthly(6) AS dados`));
      const dados = rows[0].dados;
      t.eq(dados.meses, 6, 'quantidade de meses pedida');
      t.eq(dados.volume.length, 6, 'uma linha por mês, inclusive os vazios');
      t.eq(dados.volume[0].mes.slice(-2), '01', 'série começa no primeiro dia do mês');
      t.ok(
        dados.volume.every((mes) => typeof mes.ocorrencias === 'number'),
        'contagem numérica em todos os meses',
      );
    });

    await t.test('o mês corrente conta ocorrências, vistorias e autos', async () => {
      const ocorrenciaId = await createOccurrence(db, IDS.active);
      const { rows } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT public.get_dashboard_monthly(3) AS dados`));
      const dados = rows[0].dados;
      const mesAtual = dados.volume[dados.volume.length - 1];
      t.eq(mesAtual.ocorrencias, 1, 'ocorrência do mês contada');
      t.eq(mesAtual.pendentes + mesAtual.resolvidas, 1, 'situação somada no mesmo total');

      // Vistoria do fiscal ativo na ocorrência criada acima.
      await db.as(IDS.active, 'authenticated', () =>
        db.query(
          `INSERT INTO public.vistorias
             (ocorrencia_id, fiscal_id, chegada_at, chegada_latitude, chegada_longitude,
              laudo, acao_tomada, fotos_depois)
           VALUES ($1, $2, now(), -8.0476, -34.8770, 'Vistoria de teste com laudo.', 'Notificação',
                   ARRAY['vistorias/teste-depois.jpg'])`,
          [ocorrenciaId, IDS.active],
        ));
      const { rows: depois } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT public.get_dashboard_monthly(3) AS dados`));
      const volume = depois[0].dados.volume.at(-1);
      t.eq(volume.vistorias, 1, 'vistoria contada no mês');
    });

    await t.test('o ranking por fiscal traz o mês, o nome e os números', async () => {
      const { rows } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT public.get_dashboard_monthly(3) AS dados`));
      const linhas = rows[0].dados.fiscais;
      t.ok(linhas.length >= 1, 'ranking preenchido');
      const doAtivo = linhas.find((linha) => linha.nome === 'Fiscal Ativo');
      t.ok(doAtivo, 'fiscal que registrou aparece no ranking');
      t.ok(doAtivo.registros >= 1, 'registros contados');
      t.ok(typeof doAtivo.valor === 'number', 'valor de multa sempre numérico (zero quando não há)');
    });

    await t.test('quem não registrou nada no período é listado à parte', async () => {
      const { rows } = await db.as(IDS.admin, 'authenticated', () =>
        db.query(`SELECT public.get_dashboard_monthly(3) AS dados`));
      const nomes = rows[0].dados.fiscais_sem_registro.map((fiscal) => fiscal.nome);
      t.ok(nomes.includes('Fiscal Outro'), 'fiscal sem registro no período listado');
      t.ok(!nomes.includes('Fiscal Ativo'), 'quem registrou não cai na lista de ausentes');
    });

    await t.test('fiscal comum não vê a série da conta inteira', async () => {
      await db.as(IDS.active, 'authenticated', async () => {
        const { rows } = await db.query(`SELECT public.get_dashboard_monthly(3) AS dados`);
        const dados = rows[0].dados;
        // SECURITY INVOKER: o RLS filtra. O fiscal vê o próprio trabalho, nunca
        // o número consolidado da equipe.
        const nomes = dados.fiscais.map((linha) => linha.nome);
        t.ok(!nomes.includes('Fiscal Outro'), 'não enxerga o desempenho do colega');
        t.ok(
          dados.volume.every((mes) => mes.ocorrencias <= 1),
          'contagem compatível com o que o RLS deixa ver',
        );
      });
    });

    await t.test('anônimo não executa a série mensal', async () => {
      await db.as(null, 'anon', async () => {
        await t.denies(() => db.query(`SELECT public.get_dashboard_monthly(3)`), 'série mensal como anônimo');
      });
    });

    await t.test('a função recusa período fora de 1..24 meses', async () => {
      for (const meses of [0, 25]) {
        await db.as(IDS.admin, 'authenticated', async () => {
          await t.denies(
            () => db.query(`SELECT public.get_dashboard_monthly($1)`, [meses]),
            `período de ${meses} meses`,
          );
        });
      }
    });
  },
};
