# Acesso administrativo — convite e liberação

> Documento de apoio para quem administra o SIFAU. Reúne **como o acesso funciona hoje** e o que precisa ser rodado **manualmente** no seu Supabase — o conector deste ambiente não alcança o seu projeto (`ousxaegyremkjlwkwzqh.supabase.co`), então todo SQL é executado por você no SQL Editor.

Última atualização: fluxo de **convite** (`20261208000000_convite_e_aprovacao.sql`), que substituiu o cadastro de conta pelo administrador.

---

## Sumário

1. [O que mudou no acesso](#1-o-que-mudou-no-acesso)
2. [Os três estados de uma conta](#os-três-estados-de-uma-conta)
3. [Como o administrador convida](#2-como-o-administrador-convida)
4. [O primeiro acesso da pessoa](#o-primeiro-acesso-da-pessoa)
5. [Regras do convite](#regras-do-convite)
6. [O que rodar no SQL Editor](#3-o-que-rodar-no-sql-editor)
7. [Reset do zero](#4-reset-do-zero-quando-quiser-começar-limpo)
8. [Se algo der errado](#5-se-algo-der-errado)

---

## 1. O que mudou no acesso

| Antes (cadastro pelo admin) | Agora (convite) |
|---|---|
| O administrador criava a conta e **escolhia a senha** da pessoa. | O administrador **convida o e-mail**. A pessoa escolhe a senha no primeiro acesso. |
| A senha inicial circulava por WhatsApp/telefone e devia ser trocada. | Nenhuma senha circula. O administrador nunca conhece a senha de ninguém. |
| `admin_create_fiscal(...)` gravava direto em `auth.users`. | `admin_criar_convite(...)` grava um convite; `resgatar_convite(...)` cria a conta. |
| Conta criada já nascia ativa, sem fila. | Conta **com convite** nasce ativa; conta criada por qualquer outro caminho nasce `situacao = 'pendente'` e espera liberação. |

> **Por que assim:** é o desenho que sobrevive a uma apresentação numa prefeitura. O administrador autoriza **um e-mail**, não uma pessoa inteira com senha; a autorização fica registrada (`admin_logs`); e não existe caminho de entrada que não passe por ele.

---

### Os três estados de uma conta

| `situacao` | `ativo` | O que a pessoa vê ao entrar | Como sai disso |
|---|---|---|---|
| `ativo` | `true` | entra normalmente | — |
| `pendente` | `false` | "Acesso aguardando liberação" | administrador libera no painel |
| `suspenso` | `false` | "Conta desativada" | administrador reativa no painel |

`ativo` continua sendo o que as políticas do banco checam; `situacao` é o rótulo que explica *por que* a conta está fora — e é o que o app usa para mostrar a mensagem certa.

---

## 2. Como o administrador convida

1. Entre no app com a conta administrativa.
2. **Painel Administrativo → Convidar** (botão no topo).
3. Informe nome, e-mail institucional e validade (3, 7, 15 ou 30 dias).
4. Combine o convite com a pessoa por um canal que você já usa. **Nada é enviado por e-mail** — o convite é uma autorização no banco, não uma mensagem.
5. Acompanhe em **Convites abertos**, na mesma tela: quem ainda não entrou, quem venceu e o botão de revogar.

### O primeiro acesso da pessoa

1. Na tela de entrada, **“Primeiro acesso — tenho um convite”**.
2. E-mail do convite + senha escolhida por ela (mínimo de 12 caracteres).
3. Telefone, bairro e especialidade são opcionais e podem ser preenchidos depois em **Perfil**.
4. A conta já nasce ativa e a pessoa entra direto.

Tecnicamente: `public.resgatar_convite(p_email, p_senha, p_telefone, p_bairro, p_especialidade)` consome o convite com `FOR UPDATE` (uso único de verdade, sem corrida entre dois aparelhos), grava `auth.users` com bcrypt e e-mail já confirmado, cria o perfil ativo e registra `REDEEM_INVITE` em `admin_logs`. É a **única** função aberta a `anon`, e ela não lê dado nenhum.

### Regras do convite

- Um **convite vivo por e-mail** (índice parcial `convites_email_vivo_idx`).
- **Uso único:** resgatado, não serve mais.
- **Expira em 1–30 dias.** Convite vencido **não bloqueia** um novo: ao criar outro convite para o mesmo e-mail, o vencido é marcado como revogado automaticamente.
- **Revogável** a qualquer momento pelo painel, enquanto não for usado.
- Não é possível convidar um e-mail que já tem conta — nesse caso, use recuperação de senha.

---

## 3. O que rodar no SQL Editor

Aplique a migration `20261208000000_convite_e_aprovacao.sql` (projeto existente) ou o `supabase/SETUP_COMPLETO.sql` inteiro (projeto novo). Depois:

### 3.1 Conferir quem está aguardando liberação

```sql
SELECT id, nome, email, situacao, ativo, created_at
FROM public.fiscais
WHERE ativo = false
ORDER BY created_at;
```

Cada linha aqui é alguém que **não entra**. `pendente` = nunca foi liberado; `suspenso` = foi liberado e depois desligado. As duas saídas estão no painel, no cartão da pessoa (liberar / reativar).

### 3.2 Conferir os convites abertos

```sql
SELECT email, nome, criado_em, expira_em,
       expira_em <= now() AS vencido
FROM public.convites
WHERE resgatado_em IS NULL AND revogado_em IS NULL
ORDER BY criado_em DESC;
```

### 3.3 Conferir o caminho de entrada

```sql
-- O trigger cria conta pendente (não ativa): o convite é que ativa.
SELECT pg_get_functiondef('public.handle_new_fiscal()'::regprocedure) LIKE '%pendente%' AS cria_pendente;

-- O cadastro antigo não existe mais.
SELECT count(*) AS ainda_existe
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname = 'admin_create_fiscal';

-- As funções do convite existem, com as assinaturas certas.
SELECT proname, pg_get_function_identity_arguments(oid) AS argumentos
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('admin_criar_convite', 'admin_revogar_convite', 'resgatar_convite', 'get_fiscal_directory')
ORDER BY proname;
```

Esperado: `cria_pendente = true`, `ainda_existe = 0`, e as quatro funções listadas.

### 3.4 O fiscal não consegue se autoativar

```sql
SELECT column_name
FROM information_schema.column_privileges
WHERE table_name = 'fiscais' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
ORDER BY column_name;
```

`ativo` e `situacao` **não podem aparecer**. A lista esperada é `nome`, `telefone`, `bairro`, `especialidade`, `notif_atribuicao` e `notif_sla`.

---

## 4. Reset do zero (quando quiser começar limpo)

O caminho é `supabase/RESET_DO_ZERO.sql`. Ele apaga **tudo**: tabelas, funções, políticas, os arquivos de anexos e **todas as contas**, inclusive a do administrador. O bucket `sifau-anexos` em si continua existindo, vazio — o Supabase não permite apagar bucket por SQL (nem DELETE direto em `storage.objects`); o script desliga a proteção `storage.protect_delete` só durante a limpeza e religa em seguida. Se o seu papel no SQL Editor não puder mexer nas tabelas do Storage, o script emite um aviso e o resto do reset segue: nesse caso esvazie em **Storage → sifau-anexos**.

> **Por que recriar o banco em vez de “apagar só as contas”:** as tabelas de dados não têm chave estrangeira para `auth.users`. Apagar usuários sozinhos deixaria ocorrências, vistorias, autos e logs **órfãos** — invisíveis até para o administrador. Depois do reset não sobra nada para reaparecer.

### Ordem

1. `supabase/RESET_DO_ZERO.sql` no SQL Editor.
2. `supabase/SETUP_COMPLETO.sql` inteiro.
3. **Authentication → Users → Add user → Create new user**, com “Auto Confirm User” marcado, para o seu e-mail de administrador.
4. `SELECT public.bootstrap_admin('seu@email.gov.br', 'Seu Nome');`

O ciclo inteiro (reset → instalação de novo → schema idêntico) é testado por `npm run test:reset`.

> Se o erro for `duplicate key value violates unique constraint "administradores_password_key"`, é uma constraint órfã de um schema antigo — veja a seção 5.

---

## 5. Se algo der errado

| Problema | Solução |
|---|---|
| **`administradores_password_key`** | Constraint de um schema antigo sobre uma coluna `password` que não existe mais. Apague a constraint (não recrie a coluna — a autenticação é só `auth.users`):<br>`ALTER TABLE public.administradores DROP CONSTRAINT IF EXISTS administradores_password_key;` |
| **“Não encontramos um convite para este e-mail”** | O e-mail digitado difere do convite, o convite foi revogado ou já foi usado. Confira em 3.2. |
| **“Este convite expirou”** | Crie outro no painel; o vencido é limpo sozinho. |
| **Pessoa entrou e aparece “aguardando liberação”** | A conta foi criada fora do convite (por exemplo, pelo painel do Supabase). Libere no cartão dela. |
| **Gráficos vazios** | A série depende de `created_at` das ocorrências e `emitida_em` das ordens de serviço. Troque o período para 12 meses. |
| **Erro ao aplicar o SQL** | Guarde a mensagem completa. O roteiro de aplicação continua em [`supabase/ROTEIRO_APLICACAO.md`](supabase/ROTEIRO_APLICACAO.md). |

---

*Última atualização: fluxo de convite (`20261208000000_convite_e_aprovacao.sql`).*
