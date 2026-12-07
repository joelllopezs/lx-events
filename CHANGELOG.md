# Changelog — LX - EVENTS (PDV)

Formato: o que mudou, por que, e o que fazer para atualizar. Detalhes em `docs/`.

## V6 — Comandas / Mesas
Detalhes: [docs/V6-comandas-e-mesas.md](docs/V6-comandas-e-mesas.md)

**Novo**
- Comandas/mesas: abrir, lançar itens, enviar pedido para a cozinha (impressão), conta para conferência, fechar conta (vira venda), cancelar, renomear, dividir por pessoas.
- Taxa de serviço opcional (0–30%), que aparece no recibo, na venda e no relatório.
- Permissões novas: `comandas` e `remover_itens_comanda`. Recurso desligado por padrão (Configurações → *Usar comandas / mesas*).
- Núcleo de venda único (`sale-core.ts`) para PDV e comandas.
- 99 testes (41 novos), inclusive corridas de concorrência.

**Atualizar:** **rodar `npm run db:migrate`** (migração `0003_comandas`).

## V5 — Listas responsivas (celular)
Detalhes: [docs/V5-tabelas-no-celular.md](docs/V5-tabelas-no-celular.md)

- Produtos, Estoque, Movimentações, Vendas, Bonificações, Caixa e "Últimas vendas" do Dashboard viram **cartões no celular** (sem rolagem lateral) e mantêm a tabela completa em telas maiores.
- Teste T20 renderiza as páginas reais; 58 testes no total.
- **Atualizar:** só publicar o código. Sem migração.

## V4.1 — Correção da impressão no PDV
- **Corrigido:** os botões Recibo/Pedido da tela "Venda realizada" (e a impressão automática) não imprimiam porque o cabeçalho `X-Frame-Options: DENY` da V3 bloqueava o quadro de impressão. Agora é `SAMEORIGIN` (`frame-ancestors 'self'`); outros sites continuam sem poder embutir o sistema.
- Plano B: se o quadro não carregar em 5 s, o recibo abre em outra aba e imprime.
- Teste de regressão T19 (51 testes).
- **Atualizar:** só publicar o código (reiniciar o servidor, pois é `next.config`).

## V4 — Recibo e impressão
Detalhes: [docs/V4-recibo-e-impressao.md](docs/V4-recibo-e-impressao.md)

**Novo**
- Recibo (cupom não fiscal) e pedido (cozinha/balcão) para impressora térmica de 58 ou 80 mm.
- Botões Recibo/Pedido ao concluir a venda e no detalhe da venda (reimpressão e visualização).
- Configurações → *Recibo e impressão*: nome, CNPJ/CPF, telefone, endereço, rodapé, largura, impressão automática, atendente; recibo e pedido de teste.
- Recibo trata bonificação, degustação e venda cancelada.
- Acesso ao recibo respeita permissões (autor ou `vendas` + `ver_todas_vendas`); 404 para o resto.
- Testes: 50 no total (20 novos para recibo e renderização).

**Atualizar:** nenhuma migração nova.

## V3 — Auditoria de bugs e segurança
Detalhes: [docs/V3-auditoria-e-seguranca.md](docs/V3-auditoria-e-seguranca.md)

**Corrigido**
- Deadlock em vendas simultâneas do mesmo produto.
- Travamento do sistema sob carga (auditoria abria 2ª conexão dentro da transação).
- Venda ou cancelamento entrando durante o fechamento do caixa (total do caixa errado).
- Quantidade fracionária minúscula (ex.: 0,0004) gerava item de graça.
- Desconto de 100% gerava venda de R$ 0 sem ser bonificação.
- Cancelamento de venda de outro usuário por quem não tinha "ver todas as vendas".
- Chave de idempotência de um usuário devolvia a venda de outro.
- Páginas com erro 500 por `?q=a&q=b`, datas inválidas e página gigante.

**Segurança**
- Limite de tentativas de login; tempo de resposta igual para usuário inexistente.
- Imagem de produto só `http(s)`; limites em preços, estoques, descontos e valores.
- Senha mínima de 8 caracteres; `db:seed` não redefine mais a senha do admin sem pedir.
- Cabeçalhos de segurança (anti-clickjacking, HSTS, nosniff, referrer).

**Novo**
- `tests/stress.ts` (`npm run test:stress`): 30 testes contra Postgres local.

**Atualizar:** nenhuma migração nova. Publique o código normalmente.

## V2 — Usuários, perfis e responsividade
Detalhes: [docs/V2-usuarios-e-responsividade.md](docs/V2-usuarios-e-responsividade.md)

**Novo**
- Tela **Usuários** (só administrador): criar, editar, redefinir senha, ativar/desativar.
- Perfis **Administrador**, **Gerente** e **Operador**, com permissões personalizáveis por usuário.
- Permissões lidas do banco a cada requisição (mudanças valem na hora; usuário desativado perde o acesso imediatamente).
- Layout melhor em celular (menu, PDV, Vendas, formulários, modais, avisos).

**Atualizar:** rodar `npm run db:migrate` (migração `0002_usuarios_permissoes`).

## V1
Versão original enviada: PDV, produtos, estoque, movimentações, vendas, bonificações/degustações, caixa, dashboard e exportação CSV/XLSX; perfis Administrador e Operador fixos.
