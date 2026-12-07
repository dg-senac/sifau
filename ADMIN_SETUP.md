# Configuração segura do primeiro administrador

O painel não tem e-mail/senha embutidos no código. A autorização vem exclusivamente do registro em `public.administradores` e das políticas do Supabase.

## Projeto novo

1. Siga as instruções do [`README.md`](README.md) e execute `supabase/SETUP_COMPLETO.sql` uma única vez.
2. Crie a conta do administrador em **Supabase → Authentication → Users** (o app não tem mais tela de cadastro). Use uma senha forte escolhida pelo próprio administrador; não reutilize uma senha de exemplo.
3. No **SQL Editor** do Supabase, execute com o e-mail exato da conta criada:

```sql
SELECT public.bootstrap_admin('admin@prefeitura.gov.br', 'Administrador SIFAU');
```

A função procura o usuário existente em `auth.users` e cria/atualiza seu registro administrativo. Ela não é executável pelas roles `anon` e `authenticated`; faça a operação apenas no SQL Editor administrativo. Depois, encerre e inicie a sessão do usuário para carregar o painel.

> Troque o e-mail de exemplo pelo endereço institucional real. Não compartilhe a chave `service_role` nem a senha de banco.

## Criar contas e administrar fiscais

- **Não existe cadastro público.** O administrador abre um convite em **Painel → Convidar**: nome, e-mail institucional e validade. A função `admin_criar_convite()` grava só a autorização — **não há senha no formulário**.
- A pessoa entra em **"Primeiro acesso — tenho um convite"**, confirma o e-mail e escolhe a própria senha (mínimo de 12 caracteres). `resgatar_convite()` consome o convite, cria a conta em `auth.users` com bcrypt e e-mail já confirmado, e ativa o perfil. Ninguém além dela conhece a senha.
- A lista **Convites abertos** no painel mostra quem foi autorizado e ainda não entrou, o vencimento e o botão de revogar. Convite expirado é limpo sozinho quando você cria outro para o mesmo e-mail.
- Quem for criado fora do convite fica `situacao = 'pendente'` e vê "Acesso aguardando liberação"; o administrador libera no cartão da pessoa. `suspenso` é a conta desligada depois de aprovada. O próprio fiscal não consegue se ativar (o `GRANT` de `UPDATE` em `public.fiscais` cobre apenas nome, telefone, bairro, especialidade e preferências de notificação).
- A aba **Gráficos** mostra evolução mensal (ocorrências, vistorias, autos e ordens de serviço), o confronto entre registros e conclusões, e o desempenho por fiscal no mês, incluindo quem não registrou nada no período.
- O painel permite suspender/reativar usuários, aplicar/remover banimentos, enviar mensagens, consultar localizações operacionais e fazer triagem/atribuição manual de ocorrências sem responsável a fiscais ativos.
- A localização é enviada enquanto o app está aberto e o fiscal está ativo. Informe essa coleta aos usuários e limite o acesso administrativo conforme a política municipal.
- Banir ou desativar bloqueia novas operações protegidas por RLS; dados de fiscalização e trilha de auditoria são preservados.

## Integridade e privacidade

- Não use scripts antigos que insiram administradores com um e-mail fixo ou senha de exemplo.
- Não execute `DELETE` de auditoria, ocorrências ou localizações para “limpar” o banco. A trilha é preservada para rastreabilidade e retenção deve seguir a política formal do órgão.
- Em banco já existente, aplique apenas migrations ainda pendentes; **não** reexecute o SQL completo sobre produção.
- Teste o fluxo em staging e mantenha backup antes de alterações de acesso.
