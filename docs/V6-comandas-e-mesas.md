# V6 — Comandas / Mesas

## 1. O que é
Para restaurantes e lanchonetes com atendimento à mesa: o garçom abre uma **comanda** (conta aberta com um nome livre, como "Mesa 5" ou "João"), lança os itens ao longo do atendimento, **envia os pedidos para a cozinha**, imprime a **conta para conferência** e, no final, **fecha a conta** — que vira uma venda normal.

O recurso fica **desligado por padrão** (não aparece no menu de quem só vende no balcão).

## 2. Como usar

**Ligar (administrador):** Configurações → *Usar comandas / mesas*. Depois aparece o campo **Taxa de serviço (%)** (0 = sem taxa, máximo 30).

**Atendimento**
1. **Comandas / Mesas** → digite o nome ("Mesa 5") → *Abrir*.
2. Toque nos produtos para lançar. Use **− / +** para ajustar a quantidade e a lixeira para remover.
3. **Enviar pedido**: marca os itens novos como enviados e imprime o pedido da cozinha (só o que é novo, com o nome da mesa e sem preços).
4. **Conta**: imprime a conferência de conta (itens, taxa de serviço, total e divisão por pessoas). Não é documento fiscal.
5. **Fechar conta**: escolha a forma de pagamento, informe o valor recebido (dinheiro), tire a taxa de serviço se o cliente não quiser, divida por N pessoas (apenas informativo) e confirme. Imprime o recibo.
6. **Cancelar comanda**: vazia, qualquer atendente; com itens, só quem tem a permissão de remover itens, e com motivo.

A lista de comandas se atualiza sozinha a cada 15 s, para vários garçons enxergarem as mesmas contas.

## 3. Regras importantes

- **O estoque só baixa ao fechar a conta** (não ao lançar). Se faltar estoque no fechamento, o sistema avisa e a comanda continua aberta.
- **O preço é o da hora do lançamento**: se o cardápio mudar depois, quem já pediu paga o que viu.
- **Itens já enviados para a cozinha** só podem ser diminuídos/removidos por quem tem a permissão **"Remover itens e cancelar comandas"** (gerente por padrão). Aumentar um item já enviado cria uma linha nova; a cozinha recebe só o acréscimo. Toda remoção de item enviado fica na auditoria.
- **Fechar exige caixa aberto** (como no PDV). Lançar itens não exige.
- **Nome único:** não existem duas comandas abertas com o mesmo nome (ignora maiúsculas). Depois de fechar ou cancelar, o nome volta a ficar livre.
- **Taxa de serviço:** calculada sobre (subtotal − desconto), somada ao total da venda, aparece no recibo e no relatório de vendas (coluna "Taxa de serviço"). O faturamento do dashboard e do caixa inclui a taxa, pois o cliente a paga no caixa.
- **Desconto:** só se *Permitir desconto* estiver ligado nas Configurações (mesma regra do PDV).
- Bonificação e degustação não existem em comanda (use o PDV).

## 4. Permissões

| Chave | Efeito |
|---|---|
| `comandas` | Ver a tela, abrir, lançar, enviar, imprimir, fechar e cancelar comanda vazia |
| `remover_itens_comanda` | Remover/diminuir itens já enviados e cancelar comanda com itens |

Padrões: **Operador** tem `comandas`; **Gerente** tem as duas; **Administrador** sempre tem tudo. Dá para personalizar por usuário em Usuários.

## 5. Técnico

- **Banco (migração `0003_comandas`):** tabelas `tabs` (comandas) e `tab_items` (itens, com preço congelado, `sent_at` e lote de envio); colunas novas em `sales`: `tab_id` e `service_fee`. Índice único parcial em `lower(label)` para comandas abertas.
- **Núcleo de venda compartilhado** (`src/lib/sale-core.ts`): `registerSale()` é o único código que cria vendas (PDV e fechamento de comanda): caixa, trava de produtos, estoque, desconto, taxa, pagamento e auditoria. A venda de comanda usa a chave de idempotência `tab:<id>`, então fechar duas vezes gera uma venda só.
- **Concorrência:** lançar item trava a comanda em modo compartilhado; fechar, enviar, cancelar e remover travam em modo exclusivo. Um teste de corrida (lançar itens enquanto a conta fecha, 12 rodadas) garante que nenhum item se perde nem é cobrado a mais; ao remover a trava de propósito, o teste falha em todas as rodadas.
- **Impressão:** `/comanda/[id]/imprimir?tipo=cozinha|conta` usa o mesmo mecanismo do recibo (quadro invisível, plano B em outra aba). Acesso exige a permissão `comandas` e o recurso ligado (senão 404).
- Telas: `/comandas` e `/comandas/[id]` (cartões e botões grandes para celular, barra de ações fixa na parte de baixo).

## 6. Limites desta versão
- Não há transferência de itens entre mesas nem junção de comandas (dá para cancelar e relançar).
- A divisão por pessoas é só informativa (um único pagamento por conta).
- Um único pagamento por conta (sem misturar dinheiro + cartão).
- Não há impressão automática do pedido da cozinha em impressora separada: usa a impressão do navegador.
- Conferido por testes automáticos com banco real e renderização das telas; **não foi aberto em celular físico nem impresso em impressora térmica**. Faça um ensaio completo (abrir, lançar, enviar, conta, fechar) com 2 aparelhos antes de usar com clientes.

## 7. Como atualizar
1. Publique o código.
2. **Rode `npm run db:migrate`** (migração `0003_comandas`). Sem isso as telas de comanda e a venda falham.
3. Em Configurações, ligue *Usar comandas / mesas* e defina a taxa de serviço.

SQL manual, se o migrate não aplicar:
```sql
-- (ou rode o arquivo drizzle/0003_comandas.sql inteiro)
```
