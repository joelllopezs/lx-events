# Changelog — LX - EVENTS (PDV)

Formato: o que mudou, por que, e o que fazer para atualizar. Detalhes em `docs/`.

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
