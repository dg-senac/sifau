// ============================================================================
// Suíte 10 — Convite, primeiro acesso e séries mensais
// ============================================================================
// Cobre o fluxo de entrada por convite e os gráficos:
//   1. só administrador abre convite (`admin_criar_convite`), com validade
//      entre 1 e 30 dias e um convite vivo por e-mail;
//   2. a pessoa resgata o convite (`resgatar_convite`, aberta a `anon`) e
//      escolhe a própria senha — a conta já nasce ativa e o convite é consumido;
//   3. convite inexistente, expirado, revogado ou já usado não abre porta;
//   4. ninguém consegue se autoativar por UPDATE direto nem abrir convite por
//      conta própria;
//   5. `get_dashboard_monthly()` devolve série por mês, ranking por fiscal e a
//      lista de quem não registrou nada — respeitando a RLS.
// ============================================================================

import { IDS, createOccurrence, seedScenario } from '../fixtures.mjs';

const NOVA_CONTA = {
  email: 'nova.fiscal@prefeitura.gov.br',
  nome: 'Nova Fiscal de Teste',
  senha: 'senha-de-teste-2026',
};

const OUTRA_CONTA = {
  email: 'segunda.fiscal@prefeitura.gov.br',
  nome: 'Segunda Fiscal',
  senha: 'outra-senha-forte-2026',
};

export default {
  name: 'cadastro pelo admin e séries mensais',

  async run(t) {
    const db = t.db;
    await seedScenario(db);

    /** Abre um convite como administrador. */
    const convidar = (dados = {}) => db.as(IDS.admin, 'authenticated', () =>
      db.query(
        `SELECT public.admin_criar_convite($1, $2, $3) AS id`,
        [
          dados.email ?? NOVA_CONTA.email,
          dados.nome ?? NOVA_CONTA.nome,
          dados.dias ?? 7,
        ],
      ));

    /** Primeiro acesso: consome o convite e cria a conta com a senha escolhida. */
    const resgatar = (dados = {}, como = 'anon') =>
      db.as(null, como, () =>
        db.query(
          `SELECT public.resgatar_convite($1, $2, $3, $4, $5) AS id`,
          [
            dados.email ?? NOVA_CONTA.email,
            dados.senha ?? NOVA_CONTA.senha,
            dados.telefone ?? '81999990000',
            dados.bairro ?? 'Recife Antigo',
            dados.especialidade ?? 'Posturas',
          ],
        ));

    await t.test('o convite abre a porta e a pessoa cria a própria senha', async () => {
      await convidar();
      const { rows: convite } = await db.owner(
        `SELECT email, nome, resgatado_em, expira_em > now() AS valido
           FROM public.convites WHERE email = $1`, [NOVA_CONTA.email]);
      t.eq(convite.length, 1, 'convite registrado');
      t.eq(convite[0].nome, NOVA_CONTA.nome, 'nome combinado com a administração');
      t.eq(convite[0].resgatado_em, null, 'ainda não usado');
      t.eq(convite[0].valido, true, 'dentro da validade');

      const { rows } = await resgatar();
      const id = rows[0].id;

      const { rows: perfil } = await db.owner(
        `SELECT nome, email, ativo, situacao, bairro FROM public.fiscais WHERE id = $1`, [id]);
      t.eq(perfil.length, 1, 'perfil fiscal criado no resgate');
      t.eq(perfil[0].ativo, true, 'quem tem convite entra ativo — a autorização já aconteceu');
      t.eq(perfil[0].situacao, 'ativo', 'situação coerente com o convite');
      t.eq(perfil[0].email, NOVA_CONTA.email, 'e-mail do convite, normalizado');
      t.eq(perfil[0].bairro, 'Recife Antigo', 'bairro informado no primeiro acesso');

      const { rows: usuario } = await db.owner(
        `SELECT email_confirmed_at IS NOT NULL AS confirmado, encrypted_password
           FROM auth.users WHERE id = $1`, [id]);
      t.eq(usuario[0].confirmado, true, 'e-mail já confirmado (não depende de link)');
      t.ok(!usuario[0].encrypted_password.includes(NOVA_CONTA.senha), 'senha não fica em texto claro');
      t.ok(usuario[0].encrypted_password.startsWith('$2'), 'senha gravada em bcrypt');

      const { rows: consumido } = await db.owner(
        `SELECT resgatado_em IS NOT NULL AS usado FROM public.convites WHERE email = $1`,
        [NOVA_CONTA.email]);
      t.eq(consumido[0].usado, true, 'convite é de uso único e ficou marcado');
    });

    await t.test('o convite e o resgate entram em admin_logs', async () => {
      const { rows: criacao } = await db.owner(
        `SELECT admin_id, action, target_type FROM public.admin_logs
          WHERE action = 'CREATE_INVITE' ORDER BY created_at DESC LIMIT 1`);
      t.eq(criacao.length, 1, 'abertura do convite registrada');
      t.eq(criacao[0].admin_id, IDS.admin, 'autoria do administrador preservada');
      t.eq(criacao[0].target_type, 'convite', 'alvo do log é o convite');

      const { rows: resgate } = await db.owner(
        `SELECT action FROM public.admin_logs WHERE action = 'REDEEM_INVITE'`);
      t.ok(resgate.length >= 1, 'primeiro acesso registrado');
    });

    await t.test('convite sem validade, já usado ou revogado não abre porta', async () => {
      // Sem convite: nenhum e-mail entra por conta própria.
      await t.denies(() => resgatar({ email: 'sem.convite@prefeitura.gov.br' }),
        'resgate sem convite');

      // Já usado: o primeiro acesso vale uma vez só.
      await t.denies(() => resgatar(), 'resgate de convite já consumido');

      // Expirado: `criado_em` e `expira_em` andam juntos (o CHECK impede
      // validade anterior à criação), então o teste envelhece o convite
      // inteiro em vez de forçar só o fim.
      await db.as(IDS.admin, 'authenticated', async () => {
        await db.query(`SELECT public.admin_criar_convite($1, $2, $3)`,
          [OUTRA_CONTA.email, OUTRA_CONTA.nome, 2]);
      });
      await db.owner(
        `UPDATE public.convites
            SET criado_em = now() - interval '10 days',
                expira_em = now() - interval '1 day'
          WHERE email = $1 AND resgatado_em IS NULL`,
        [OUTRA_CONTA.email]);
      await t.denies(() => resgatar({ email: OUTRA_CONTA.email, senha: OUTRA_CONTA.senha }), 'convite expirado');

      // Revogado pelo administrador antes do primeiro acesso.
      await db.as(IDS.admin, 'authenticated', async () => {
        await db.query(`SELECT public.admin_criar_convite($1, $2, $3)`,
          [OUTRA_CONTA.email, OUTRA_CONTA.nome, 7]);
        const { rows } = await db.query(
          `SELECT id FROM public.convites WHERE email = $1 AND revogado_em IS NULL ORDER BY criado_em DESC LIMIT 1`,
          [OUTRA_CONTA.email]);
        await db.query(`SELECT public.admin_revogar_convite($1)`, [rows[0].id]);
      });
      await t.denies(() => resgatar({ email: OUTRA_CONTA.email, senha: OUTRA_CONTA.senha }), 'convite revogado');
    });

    await t.test('convite exige validade entre 1 e 30 dias e um por e-mail', async () => {
      await db.as(IDS.admin, 'authenticated', async () => {
        await t.denies(() => db.query(`SELECT public.admin_criar_convite($1,$2,$3)`,
          ['zero@prefeitura.gov.br', 'Zero Dias', 0]), 'validade zero');
        await t.denies(() => db.query(`SELECT public.admin_criar_convite($1,$2,$3)`,
          ['longo@prefeitura.gov.br', 'Longo Demais', 31]), 'validade acima de 30 dias');
        await t.denies(() => db.query(`SELECT public.admin_criar_convite($1,$2,$3)`,
          [NOVA_CONTA.email, NOVA_CONTA.nome, 7]), 'convite para quem já tem conta');
      });
    });

    await t.test('senha curta é recusada no resgate', async () => {
      await convidar({ email: 'senha.curta@prefeitura.gov.br', nome: 'Senha Curta' });
      await t.denies(() => resgatar({ email: 'senha.curta@prefeitura.gov.br', senha: 'curta123' }),
        'senha com menos de 12 caracteres');
      // O convite continua válido: a recusa não pode queimá-lo.
      const { rows } = await db.owner(
        `SELECT resgatado_em FROM public.convites WHERE email = $1`, ['senha.curta@prefeitura.gov.br']);
      t.eq(rows[0].resgatado_em, null, 'convite preservado após senha recusada');
    });

    await t.test('fiscal comum e anônimo não abrem convite', async () => {
      for (const ator of [IDS.active, IDS.suspended, IDS.pending]) {
        await db.as(ator, 'authenticated', async () => {
          await t.denies(
            () => db.query(`SELECT public.admin_criar_convite($1,$2,$3)`,
              [`invasor-${ator.slice(0, 4)}@prefeitura.gov.br`, 'Invasor', 7]),
            'admin_criar_convite por fiscal comum',
          );
        });
      }
      await db.as(null, 'anon', async () => {
        await t.denies(
          () => db.query(`SELECT public.admin_criar_convite($1,$2,$3)`,
            ['anon@prefeitura.gov.br', 'Anônimo', 7]),
          'admin_criar_convite como anônimo',
        );
      });
    });

    await t.test('a lista de convites abertos é só do administrador', async () => {
      await convidar({ email: OUTRA_CONTA.email, nome: OUTRA_CONTA.nome, dias: 7 });
      const comoAdmin = await db.as(IDS.admin, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.convites`)).rows[0].n));
      t.ok(comoAdmin >= 1, 'administrador enxerga os convites');

      const comoFiscal = await db.as(IDS.active, 'authenticated', async () =>
        Number((await db.query(`SELECT count(*) AS n FROM public.convites`)).rows[0].n));
      t.count(comoFiscal, 0, 'convite alheio não aparece para o fiscal');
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
