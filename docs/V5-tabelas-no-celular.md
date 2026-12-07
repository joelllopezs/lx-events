# V5 — Listas responsivas (celular)

## O que mudou
Todas as listas do sistema agora têm **duas versões**: **cartões** em telas menores que 768 px (celular) e a **tabela completa** a partir de 768 px (tablet/computador). No celular não há mais rolagem horizontal.

| Tela | Cartão no celular mostra |
|---|---|
| Produtos | Nome, SKU, categoria, preço, estoque (com selo "Baixo"), situação e os botões Editar/Ativar |
| Estoque | Nome, SKU, saldo (destacado se baixo), mínimo e o botão de ajuste/entrada |
| Movimentações | Produto, tipo, quantidade (verde/vermelho), saldo antes → depois, data, responsável, observação |
| Vendas | Código, situação, total, itens, forma de pagamento, troco, data, responsável e o botão Detalhes |
| Bonificações | Quantidade e produto, venda, data, valor de referência, cobrado, responsável |
| Caixa (fechados) | Período, vendas, faturamento, esperado, contado, diferença (colorida) e observação |
| Dashboard — Últimas vendas | Código, situação, data, pagamento, operador e total |
| Usuários | (já era assim desde a V2) |

## Como funciona
Cada tela renderiza os dois blocos e o CSS escolhe qual mostrar: cartões `md:hidden`, tabela `hidden md:block`. Os botões de ação (diálogos de produto, estoque, detalhes de venda) são os mesmos componentes nas duas versões, então o comportamento e as permissões não mudam. Nenhuma consulta nova ao banco, nenhuma migração.

## Testes
`T20` renderiza cada página real com dados do banco e confere que existem os cartões e a tabela e que o conteúdo-chave (nome do produto, código da venda...) aparece nas duas versões. 58 testes no total.

## Limites
- Conferido por renderização do HTML e por build; **não foi aberto em celular físico nem em navegador** (não havia navegador disponível no ambiente de desenvolvimento). Teste em 1 ou 2 aparelhos (Android e iPhone) e me diga se algo ficou apertado.
- O PDV (tela de vendas) já era responsivo desde a V2 e não mudou.

## Como atualizar
Só publicar o código. Sem migração.
