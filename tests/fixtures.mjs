// ============================================================================
// SIFAU — Cenários compartilhados entre suítes
// ============================================================================
// Um cenário base reproduzível: um administrador, um fiscal criado pelo
// administrador (já ativo), um fiscal suspenso e dois ativos. As suítes partem
// daqui para não repetirem a mesma montagem.
//
// O cadastro público não existe mais: toda conta nasce pelo administrador, já
// ativa. `IDS.suspended` representa quem foi **desativado** depois — o único
// caminho que ainda produz `ativo = false`, e o que o painel precisa mostrar
// como "Suspenso".
// ============================================================================

export const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  suspended: '22222222-2222-4222-8222-222222222222',
  active: '33333333-3333-4333-8333-333333333333',
  other: '44444444-4444-4444-8444-444444444444',
  banned: '55555555-5555-4555-8555-555555555555',
};

export const EMAILS = {
  admin: 'admin@prefeitura.gov.br',
  suspended: 'suspenso@prefeitura.gov.br',
  active: 'ativo@prefeitura.gov.br',
  other: 'outro@prefeitura.gov.br',
  banned: 'banido@prefeitura.gov.br',
};

/**
 * Monta o cenário base.
 *
 * @param {object} db        handle devolvido por createDatabase()
 * @param {object} [options]
 * @param {string[]} [options.suspend]  ids de fiscais que devem sair suspensos
 *
 * O administrador sai daqui com o perfil fiscal ATIVO, e isso é exigido de
 * `bootstrap_admin()` — não forçado aqui. O defeito B2 era justamente
 * `bootstrap_admin()` gravar a linha em `administradores` sem ativar o fiscal,
 * o que deixava `is_active_fiscal() = false` e derrubava toda operação que
 * dependesse dela. Se essa correção regredir, as suítes falham em massa, em
 * vez de passarem por causa de um contorno no cenário de teste.
 */
export async function seedScenario(db, { suspend = [IDS.suspended] } = {}) {
  await db.createAuthUser({
    id: IDS.admin,
    email: EMAILS.admin,
    meta: { nome: 'Administrador SIFAU', telefone: '8100000000', bairro: 'Centro' },
  });
  await db.owner(`SELECT public.bootstrap_admin($1, $2)`, [EMAILS.admin, 'Administrador SIFAU']);

  await db.createAuthUser({
    id: IDS.suspended,
    email: EMAILS.suspended,
    meta: { nome: 'Fiscal Suspenso', telefone: '8111111111', bairro: 'Boa Viagem' },
  });
  await db.createAuthUser({
    id: IDS.active,
    email: EMAILS.active,
    meta: { nome: 'Fiscal Ativo', telefone: '8122222222', bairro: 'Pina' },
  });
  await db.createAuthUser({
    id: IDS.other,
    email: EMAILS.other,
    meta: { nome: 'Fiscal Outro', telefone: '8133333333', bairro: 'Centro' },
  });

  // O trigger já deixa todo mundo ativo. A suspensão passa pelo RPC do painel
  // — e não por UPDATE direto — para exercitar o caminho real de desativação.
  for (const fiscalId of suspend) {
    await db.as(IDS.admin, 'authenticated', async () => {
      await db.query(`SELECT public.set_fiscal_active($1, false)`, [fiscalId]);
    });
  }

  return IDS;
}

/** Payload padrão de uma ocorrência válida (descrição ≥ 20 caracteres). */
export function occurrencePayload(fiscalId, overrides = {}) {
  return {
    fiscal_registrou: fiscalId,
    categoria: 'Buraco na via',
    subcategoria: 'Asfalto',
    descricao: 'Buraco de grande porte na pista, com risco para veículos e pedestres.',
    urgencia: 'Alta',
    bairro: 'Boa Viagem',
    endereco: 'Av. Boa Viagem, 1000',
    sla_deadline: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
    ...overrides,
  };
}

/**
 * Caminho de um arquivo no bucket `sifau-anexos`, no formato que o app grava
 * depois do passo 10: `{fiscal_id}/{ano}/{mes}/{anexo_id}.jpg`.
 *
 * É ISTO que as colunas `ocorrencias.fotos` e `vistorias.fotos_depois` guardam
 * agora: o caminho, nunca o arquivo.
 */
export const SAMPLE_STORAGE_PATH =
  '33333333-3333-4333-8333-333333333333/2026/10/foto-de-teste.jpg';

/**
 * Arquivo EMBUTIDO (data URL base64) — o formato antigo, hoje proibido.
 *
 * Nenhuma coluna do banco aceita mais arquivo dentro da linha: as cinco
 * (`ocorrencias.fotos`, `vistorias.fotos_depois`, `autos_infracao.assinatura_autuado`,
 * `documentos.arquivo_path` e `admin_messages.attachments`) são vigiadas pelo
 * gatilho `reject_inline_base64`. Este valor existe só para provar a recusa, e
 * existe teste para isso: foi o base64 dentro da linha que fez o banco encher
 * em ~63 ciclos de fiscalização.
 */
export const SAMPLE_PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQ==';

/**
 * Insere uma ocorrência como o fiscal informado e devolve o id.
 *
 * Usa exatamente as colunas que o app realmente envia (`NewOccurrence.tsx`),
 * respeitando os grants por coluna do schema — inclusive `fotos`.
 */
export async function createOccurrence(db, fiscalId, { fotos = [], ...overrides } = {}) {
  const payload = occurrencePayload(fiscalId, overrides);
  return db.as(fiscalId, 'authenticated', async () => {
    const { rows } = await db.query(
      `INSERT INTO public.ocorrencias
         (fiscal_registrou, categoria, subcategoria, descricao, urgencia, bairro, endereco, fotos, sla_deadline)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id`,
      [
        payload.fiscal_registrou, payload.categoria, payload.subcategoria,
        payload.descricao, payload.urgencia, payload.bairro, payload.endereco,
        fotos, payload.sla_deadline,
      ],
    );
    return rows[0].id;
  });
}

/** Executa `fn` como administrador e devolve o valor. */
export async function asAdmin(db, fn) {
  return db.as(IDS.admin, 'authenticated', fn);
}
