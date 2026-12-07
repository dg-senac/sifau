# Acesso administrativo — roteiro arquivado

Documento de apoio para quem administra o SIFAU. Reúne o que já foi feito no
acesso e o que falta rodar **manualmente** no seu Supabase, porque o sandbox de
desenvolvimento não alcança o seu projeto (`ousxaegyremkjlwkwzqh.supabase.co`).

Última atualização: entrega do cadastro pelo administrador e dos gráficos
mensais (`20261207000000_cadastro_por_admin_e_series_mensais.sql`).

---

## 1. O que mudou no acesso

| Antes | Agora |
| --- | --- |
| Qualquer pessoa criava conta na tela de entrada. | **Não existe cadastro público.** A conta é criada pelo administrador no painel. |
| A conta nascia `ativo = false` e esperava aprovação. | A conta nasce `ativo = true` e a pessoa entra direto. |
| "Aprovando" a conta, o administrador liberava o primeiro acesso. | `ativo = false` passa a significar **suspensão**; reativar devolve o acesso. |
| O próprio fiscal podia gravar `ativo = true` na própria linha (`fiscais_update_self`). | O `UPDATE` em `public.fiscais` ficou restrito a nome, telefone, bairro, especialidade e preferências de notificação. |

Consequência prática: as contas antigas que estão com `ativo = false` precisam
ser decididas uma a uma — ou sejam reativadas pelo painel, ou fiquem suspensas.
A consulta da etapa 3 lista quem está nessa situação.

## 2. Como o administrador cria uma conta

1. Entre no app com a conta administrativa.
2. **Painel Administrativo → Nova conta** (botão no topo, ao lado do ícone de logs).
3. Preencha nome, e-mail, senha inicial (mínimo de 12 caracteres), telefone,
   bairro e especialidade.
4. Entregue e-mail e senha à pessoa por um canal seguro e peça que ela troque a
   senha em **Perfil** no primeiro acesso.

O caminho técnico é a função `public.admin_create_fiscal(...)`, que grava
`auth.users` e `public.fiscais` na mesma transação, com a senha em bcrypt e o
e-mail já confirmado. Ela só executa para quem está em `public.administradores`
(`is_admin()`), e registra a ação em `admin_logs` como `CREATE_FISCAL`.

> Se o Supabase tiver "Enable signup" desligado em **Authentication → Providers →
> Email**, isso não afeta este fluxo: o administrador não usa o endpoint público
> de cadastro. Recomendo **deixar o signup desligado** — é uma camada a mais.

## 3. O que rodar no SQL Editor

Rode **uma vez**, no projeto em uso, depois de aplicar a migration
`20261207000000_cadastro_por_admin_e_series_mensais.sql` (ou o
`supabase/SETUP_COMPLETO.sql`, se for projeto novo).

### 3.1 Conferir quem ficou suspenso

```sql
SELECT id, nome, email, ativo, created_at
FROM public.fiscais
WHERE ativo = false
ORDER BY created_at;
```

Cada linha aqui é uma conta que **não entra** no sistema. Reative pelo painel
(botão de reativar no cartão da pessoa) ou deixe suspensa de propósito.

### 3.2 Confirmar que o cadastro público não é mais caminho de entrada

```sql
-- O trigger deve criar o perfil já ativo.
SELECT pg_get_functiondef('public.handle_new_fiscal()'::regprocedure) LIKE '%true%' AS cria_ativo;

-- O fiscal não pode mais alterar `ativo` na própria linha.
SELECT privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_name = 'fiscais' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
ORDER BY column_name;
```

O primeiro resultado deve ser `true`. No segundo, **`ativo` não pode aparecer** —
a lista esperada é `nome`, `telefone`, `bairro`, `especialidade`,
`notif_atribuicao` e `notif_sla` (o schema aplicado neste repositório tem essas
duas colunas de notificação).

### 3.3 Conferir as funções novas

```sql
SELECT proname, pg_get_function_identity_arguments(oid) AS argumentos
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('admin_create_fiscal', 'get_dashboard_monthly', 'get_fiscal_directory')
ORDER BY proname;
```

Esperado: as três funções existem, com `p_meses integer` em
`get_dashboard_monthly` e seis argumentos textos em `admin_create_fiscal`.

### 3.4 Teste rápido dos gráficos

```sql
-- Rode logado como administrador, pela API (não no SQL Editor: aqui não há JWT).
SELECT public.get_dashboard_monthly(6);
```

No SQL Editor o resultado é **acesso negado por design** (`SECURITY INVOKER` sem
`auth.uid()`). O teste real é abrir **Painel → Gráficos** no app.

## 4. Conta de teste

A conta usada nos testes manuais foi criada no projeto de desenvolvimento com
senha temporária e **não** é registrada neste arquivo. Se você precisar dela de
novo, redefina a senha em **Authentication → Users** e apague o registro depois.

## 5. Se algo der errado

- **Pessoa não consegue entrar depois de criada:** confira `ativo` na etapa 3.1 e
  se o e-mail em `auth.users` é o mesmo do `public.fiscais`.
- **"Já existe uma conta com este e-mail":** a conta existe em `auth.users`. Use
  a recuperação de senha em vez de criar de novo, ou apague o usuário órfão em
  **Authentication → Users** antes.
- **Gráficos vazios:** a série depende de `created_at` das ocorrências e
  `emitida_em` das ordens de serviço. Registros criados antes da data de corte do
  período não aparecem — troque o período para 12 meses e confira.
- **Erro ao aplicar o SQL:** guarde a mensagem completa. O roteiro de aplicação
  do banco continua em [`supabase/ROTEIRO_APLICACAO.md`](supabase/ROTEIRO_APLICACAO.md).
