# V4 — Recibo e impressão

## 1. O que é
Impressão de **recibo (cupom não fiscal)** e de **pedido (cozinha/balcão)**, com dados do estabelecimento configuráveis, papel de 58 mm ou 80 mm e impressão automática opcional.

> O recibo **não é documento fiscal** e sempre sai com esse aviso. O sistema não emite NFC-e/SAT.

## 2. Como usar

**Configurar (administrador ou quem tem a permissão `configuracoes`):** Configurações → *Recibo e impressão*
- Nome do estabelecimento (obrigatório), CNPJ/CPF, telefone, endereço, mensagem de rodapé.
- Largura do papel: 80 mm (padrão) ou 58 mm.
- *Abrir a impressão automaticamente ao concluir a venda* (desligado por padrão).
- *Mostrar o nome do atendente* (ligado por padrão).
- Botões **Ver recibo de teste** e **Ver pedido de teste** abrem uma venda de exemplo (com desconto, bonificação e degustação) para conferir o layout antes de usar.

**Na venda (PDV):** a tela "Venda realizada" tem os botões **Recibo** e **Pedido**. Com a impressão automática ligada, o recibo abre sozinho ao concluir.

**Reimprimir:** Vendas → *Detalhes* → **Recibo**, **Pedido** ou **Visualizar** (abre a página com botões para trocar entre recibo/pedido e 58/80 mm).

## 3. Conteúdo

**Recibo:** cabeçalho do estabelecimento, "CUPOM NÃO FISCAL", número e data da venda, atendente, itens (quantidade × preço, unidade quando não for UN), subtotal e desconto (se houver), total, forma de pagamento, recebido e troco (dinheiro), rodapé.
- Itens de **bonificação** e **degustação** aparecem marcados.
- Venda **cancelada** sai com o aviso "VENDA CANCELADA", data e motivo.

**Pedido:** número grande da venda, hora, itens em letra grande, sem preços e sem pagamento.

Os nomes dos produtos vêm do cadastro atual (se um produto for renomeado depois, o recibo antigo mostra o nome novo).

## 4. Como funciona (técnico)

- Página `GET /recibo/[id]?tipo=recibo|pedido&w=58|80[&embed=1][&auto=1]` (`src/app/recibo/[id]/page.tsx`), fora do layout com menu, com CSS de impressão (`@page size`) e fonte monoespaçada.
- `src/lib/print.ts` → `printReceipt(id, tipo)`: carrega a página num **iframe invisível** e chama `window.print()`. Não abre janela (não cai em bloqueador de pop-up) e funciona logo após a venda sem clique extra. **Plano B:** se o quadro não carregar em 5 s, abre a página do recibo em outra aba, que imprime sozinha (o navegador pode pedir para permitir pop-ups).
- Isso exige que o cabeçalho de segurança seja `X-Frame-Options: SAMEORIGIN` (não `DENY`); há um teste (T19) que garante isso.
- `src/lib/receipt.ts`: `getReceiptSettings()`, `loadReceiptSale()` e `canSeeSale()`.
- Configurações guardadas na tabela `settings` (chaves `receipt_*`); **não há migração nova**.
- `/recibo/teste` só abre para quem tem `configuracoes`.

**Quem pode ver um recibo:** o autor da venda, ou quem tem `vendas` **e** `ver_todas_vendas`. Em qualquer outro caso (inclusive id inexistente ou inválido) a resposta é 404, sem revelar se a venda existe.

**Validação:** nome obrigatório, tamanhos máximos (nome 60, documento 30, endereço 120, telefone 30, rodapé 160) e largura só 58 ou 80, tudo checado no servidor. Textos são renderizados pelo React (escapados), então não há injeção de HTML.

## 5. Requisitos e limites

- Usa a **impressão do navegador**: a impressora térmica precisa estar instalada no dispositivo (Windows/macOS/Linux/ChromeOS) ou acessível por serviço de impressão no Android (ex.: app do fabricante ou RawBT). Em celular/tablet a janela de impressão do sistema abre; na primeira vez escolha a impressora.
- Para imprimir **sem janela de confirmação**, o Chrome pode ser iniciado em modo quiosque (`--kiosk-printing`). Isso é configuração do computador, não do sistema.
- **Não** há impressão direta ESC/POS (USB/Bluetooth/guilhotina automática) nesta versão.
- Sem logotipo e sem QR Code de PIX no recibo (possíveis evoluções).
- Testado: lógica, permissões, HTML gerado (50 testes). **Não testado em impressora física nem em todos os navegadores/celulares** — faça um teste de papel com a impressora do cliente antes de entregar.

## 6. Como atualizar
Publique o código. Nenhuma migração nova. Depois, em Configurações, preencha os dados do estabelecimento e imprima o recibo de teste.
