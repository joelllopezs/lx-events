# V3 — Auditoria de bugs e segurança

Método: leitura do código crítico (vendas, estoque, caixa, exportação, autenticação) e testes com as ações reais do app contra um Postgres local, com concorrência. Resultado: 30/30 testes passando (a suíte cresceu para 50 na V4) (`npm run test:stress`).

## 1. Bugs de concorrência e dinheiro

| # | Problema | Efeito | Correção |
|---|---|---|---|
| 1 | Deadlock: o `INSERT` em `sale_items` (chave estrangeira) pegava trava fraca no produto antes do `UPDATE` do saldo | Duas vendas simultâneas do mesmo produto se travavam; uma falhava | Produto lido com `FOR UPDATE` (em ordem de id) antes de inserir os itens — `pdv/actions.ts` |
| 2 | Auditoria dentro da transação usava outra conexão do pool | Com várias vendas ao mesmo tempo o pool esgotava e o sistema travava | `audit()` aceita `tx` e usa a mesma conexão; dentro de transação, falha no log desfaz a operação — `lib/audit.ts` |
| 3 | Venda/cancelamento podia entrar durante o fechamento do caixa | Venda fora do resumo; "dinheiro esperado" errado | Venda e cancelamento travam o caixa com `FOR SHARE`; o fechamento usa `FOR UPDATE` |
| 4 | Quantidade `0,0004` aceita | Total R$ 0,00 e estoque sem baixa (item de graça) | Quantidade mínima 0,001 e múltipla de 0,001 |
| 5 | Desconto igual ao subtotal | Venda de R$ 0 sem pagamento e sem ser bonificação | Bloqueado; mensagem orienta usar Bonificação/Degustação |
| 6 | Cancelamento não checava de quem era a venda | Quem tinha `cancelar_vendas` mas não `ver_todas_vendas` cancelava venda alheia por id | Só cancela venda própria sem `ver_todas_vendas` |
| 7 | Chave de idempotência global | Usuário B recebia dados da venda do usuário A usando a mesma chave | Chave só devolve vendas do próprio usuário |

## 2. Segurança

- **Login:** limite por usuário+IP (6), por IP (20) e por usuário (40) em 15 minutos, baseado em `audit_logs` (`LOGIN_FAILED`), sem tabela nova. Quando o usuário não existe, o servidor ainda executa um `bcrypt` (hash falso) para não revelar quais usuários existem pelo tempo de resposta. Senha com no máximo 200 caracteres.
- **JWT:** verificação fixa em `HS256`.
- **Imagem do produto:** só `http://` ou `https://` (bloqueia `javascript:` e `data:`).
- **Senhas:** mínimo 8 caracteres (novos usuários e seed). `db:seed` não redefine a senha do admin existente; para redefinir use `RESET_ADMIN_PASSWORD=true`.
- **Cabeçalhos HTTP** (`next.config.mjs`): `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, CSP com `frame-ancestors 'self'`, `base-uri`, `form-action` e `object-src`. O CSP não restringe `script-src` de propósito (o Next injeta scripts inline).
- **Nada de SQL injection:** todas as consultas são parametrizadas (Drizzle).

## 3. Robustez de entrada

- Parâmetros de URL repetidos (`?q=a&q=b`) não derrubam mais as páginas (`src/lib/params.ts`).
- Datas inválidas (`2026-13-45`, `2026-02-31`) são ignoradas; página limitada a 1–100000.
- Busca com `%` e `_` é literal (`likeEscape`).
- Números: `parseDecimal` rejeita `1e5`, `0x10`, `Infinity`.
- Limites: preços e custos até 10.000.000; estoque até 1.000.000; desconto, valor recebido e valor inicial do caixa até 1.000.000; contado no fechamento até 10.000.000; textos com tamanho máximo.
- IDs validados como UUID antes de chegar ao banco.
- Erros do Postgres viram mensagens claras (valor grande demais, valor inválido, sistema ocupado).

## 4. Testes (`tests/stress.ts`)

Roda as server actions reais contra Postgres **local** (`npm run test:stress`; apaga as tabelas e recusa bancos que não sejam localhost). Cobre:

- 40 vendas simultâneas com estoque 10 → exatamente 10 vendas, estoque 0
- 25 cliques com a mesma chave → 1 venda; chave alheia não vaza
- Quantidade fracionária, desconto 100%, valores absurdos
- 12 rodadas de fechamento de caixa durante vendas
- Cancelamento por quem não pode; 10 cancelamentos simultâneos → estoque restaurado 1 vez
- Permissões (operador, usuário inativo, sem sessão, bonificação)
- Entradas maliciosas em produto e estoque
- Parâmetros de URL maliciosos
- Limite de tentativas de login e login correto
- 60 vendas multi-produto em ordens diferentes sem deadlock; auditoria de cada venda
- Saldo de cada produto = saldo inicial + soma das movimentações; nenhum estoque negativo

## 5. Pontos em aberto (decisões de negócio)

- O limite de login pode ser usado para bloquear o admin de propósito por 15 minutos. Opção futura: liberação manual.
- Desconto não tem permissão própria nem teto de porcentagem quando a configuração está ligada.
- `1.500` sem vírgula é lido como 1,5 (ponto decimal); `1.500,00` funciona.
- O PDV exige conexão o tempo todo (sem modo offline).
- Tabelas restantes ainda rolam na horizontal no celular.

## 6. Como atualizar
Sem migração nova além da `0002`. Publique o código. Se usava `db:seed` para trocar a senha do admin, passe a usar `RESET_ADMIN_PASSWORD=true npm run db:seed`.
