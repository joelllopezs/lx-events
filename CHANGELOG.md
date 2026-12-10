# Changelog — LX - EVENTS (PDV)

Formato: o que mudou, por que, e o que fazer para atualizar. Detalhes em `docs/`.

## V8 — Senhas, desbloqueio e auditoria
Detalhes: [docs/V8-senhas-e-auditoria.md](docs/V8-senhas-e-auditoria.md)

**Novo**
- Administrador redefine a senha de um usuário (senha temporária, mostrada uma vez); troca obrigatória no primeiro acesso, imposta no servidor.
- "Alterar senha" para qualquer usuário; trocar/redefinir derruba as sessões antigas (cookie roubado deixa de valer).
- Desbloqueio de login pelo administrador (histórico preservado) e etiquetas de bloqueio na lista de usuários.
- `npm run admin:reset`: recuperação de emergência do administrador.
- Tela **Auditoria** (só admin): filtros, busca, paginação, exportação CSV/Excel.
- Regras de senha (8+, sem o usuário, sem senhas comuns) e limite de tentativas ao trocar a senha.
- 147 testes (+42), com teste de mutação das proteções.

**Atualizar:** **rodar `npm run db:migrate`** (migração `0004_senha_temporaria`).

## V7 — Operação e confiabilidade
Detalhes: [docs/V7-operacao-e-confiabilidade.md](docs/V7-operacao-e-confiabilidade.md)

**Novo**
- Roteiro de ensaio de campo (`docs/ENSAIO-DE-CAMPO.md`).
- Backup e restauração próprios, sem `pg_dump`: `npm run db:backup` / `npm run db:restore` (com checksums, foto consistente, restauração só em banco novo e vazio).
- `GET /api/health` para monitores de disponibilidade.
- Sentry opcional (`SENTRY_DSN`), configurado para **não enviar cookies, cabeçalhos, corpo, IP nem dados do usuário**.
- Telas de erro amigáveis; erros inesperados das ações agora também vão ao monitoramento.
- CI no GitHub Actions (migrações do zero, tipos, testes, backup e build).
- `.env.example`; `engines: node >=20.19`.
- 115 testes (105 de estresse + 10 de backup/restauração).

**Atualizar:** rodar `npm install` (nova dependência `@sentry/nextjs`). **Sem migração nova.**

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
