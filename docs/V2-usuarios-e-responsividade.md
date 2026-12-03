# V2 — Usuários, perfis e responsividade

## 1. Objetivo
Permitir criar usuários com perfis diferentes, controlar o que cada um enxerga e faz, e melhorar o uso em telas pequenas.

## 2. Perfis e permissões

| Perfil | Padrão |
|---|---|
| **Administrador** | Tudo, inclusive Usuários. Sempre tem todas as permissões (não é personalizável). |
| **Gerente** | Tudo da operação, exceto Configurações e Usuários. |
| **Operador** | Dashboard, PDV, Vendas, Bonificações e Caixa; vê só as próprias vendas. |

Cada permissão libera uma tela ou uma ação (definidas em `src/lib/permissions.ts`):

| Grupo | Chave | O que libera |
|---|---|---|
| Telas | `dashboard`, `pdv`, `vendas`, `bonificacoes`, `caixa`, `produtos`, `estoque`, `movimentacoes`, `configuracoes` | Acesso à tela correspondente |
| Dados e ações | `ver_todas_vendas` | Ver vendas, bonificações e números de todos (sem isso, só os próprios) |
| | `ver_custos` | Custo, lucro, estoque baixo e ranking no dashboard |
| | `cancelar_vendas` | Cancelar vendas |
| | `dar_bonificacao` | Bonificação e degustação no PDV |

A tela **Usuários** é exclusiva de administrador (`requireAdmin`).

**Personalização:** na tela de usuário, a opção "Personalizar" grava uma lista própria de permissões. Sem ela, vale o padrão do perfil (coluna `permissions` = `null`).

## 3. Como funciona (técnico)

- **Banco** (migração `0002_usuarios_permissoes`): novo valor `MANAGER` no enum `role` e coluna `users.permissions` (`jsonb`, nula = padrão do perfil). Usuários existentes não mudam. A coluna antiga `can_give_bonus` continua sendo respeitada para quem não tem lista personalizada.
- **Sessão** (`src/lib/session.ts`, `src/lib/auth.ts`): o cookie guarda só o id do usuário. A cada requisição o servidor carrega perfil, permissões e situação do banco (uma consulta por requisição, com `cache` do React). Por isso alterar permissões ou desativar um usuário vale imediatamente.
- **Proteção em camadas:**
  1. Menu mostra só o que o usuário pode abrir (`navFor` em `src/components/nav.ts`).
  2. Páginas usam `requirePermission(perm)`; sem permissão, redireciona para a primeira tela permitida, ou para `/sem-acesso`.
  3. Ações do servidor usam `permOrThrow(perm)` (`src/lib/guard.ts`). Esconder um botão não é segurança; a checagem real é no servidor.
  4. Exportações (`/exportar/[tipo]`) exigem a permissão da tela correspondente.
  5. Consultas de vendas, bonificações e dashboard filtram por usuário quando falta `ver_todas_vendas`.
- **Regras de segurança em Usuários:** não é possível desativar a si mesmo, nem remover o último administrador ativo. Criação e edição ficam na auditoria (`USER_CREATE`, `USER_UPDATE`).

## 4. Responsividade

- Menu lateral: fecha ao navegar, trava a rolagem do fundo, aceita ESC, respeita a área segura do iPhone, itens com altura de toque confortável.
- PDV: botões do carrinho maiores, botão fixo acima da barra do iPhone, grade de produtos ajustada por largura.
- Vendas: no celular a tabela mostra Código, Data, Total e Pagamento; colunas secundárias aparecem em telas maiores. Filtros em grade.
- Usuários: cartões no celular, tabela em telas maiores.
- Campos com fonte de 16px no celular (evita zoom automático no iOS), modais e avisos respeitando as bordas da tela.
- **Pendente:** Produtos, Estoque, Movimentações, Bonificações e Caixa ainda usam rolagem horizontal no celular.

## 5. Arquivos principais

Novos: `src/lib/permissions.ts`, `src/lib/guard.ts` (ampliado), `src/app/(app)/usuarios/*`, `src/app/(app)/sem-acesso/page.tsx`, `drizzle/0002_usuarios_permissoes.sql`.
Alterados: `src/db/schema.ts`, `src/lib/session.ts`, `src/lib/auth.ts`, `src/components/nav.ts`, `src/components/sidebar.tsx`, `src/components/ui.tsx`, `src/lib/report-filters.ts`, `src/lib/reports.ts`, `src/app/(app)/_dashboard/data.ts`, telas e ações de cada módulo.

## 6. Como atualizar
1. Publique o código.
2. `npm run db:migrate` (ou rode o SQL abaixo no Neon se o migrate não aplicar):
   ```sql
   ALTER TYPE "public"."role" ADD VALUE IF NOT EXISTS 'MANAGER' BEFORE 'OPERATOR';
   ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "permissions" jsonb;
   ```
3. Faça login como administrador e abra **Usuários** para criar gerentes e operadores.

Importante: sem a migração, o login falha com `column "permissions" does not exist`.
