# LX - EVENTS

Documentação: [CHANGELOG](CHANGELOG.md) · [V2 — usuários e responsividade](docs/V2-usuarios-e-responsividade.md) · [V3 — auditoria e segurança](docs/V3-auditoria-e-seguranca.md) · [V4 — recibo e impressão](docs/V4-recibo-e-impressao.md) · [V5 — listas no celular](docs/V5-tabelas-no-celular.md) · [V6 — comandas e mesas](docs/V6-comandas-e-mesas.md) · [V7 — operação](docs/V7-operacao-e-confiabilidade.md) · [V8 — senhas e auditoria](docs/V8-senhas-e-auditoria.md) · [Ensaio de campo](docs/ENSAIO-DE-CAMPO.md) · [Backup](docs/BACKUP-E-RECUPERACAO.md) · [Monitoramento](docs/MONITORAMENTO.md)

Next.js (App Router) + TypeScript + Tailwind + Drizzle ORM + Neon PostgreSQL.

## Rodar localmente
1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_USERNAME` e `ADMIN_PASSWORD`.
3. `npm run db:migrate` (cria as tabelas no Neon)
4. `npm run db:seed` (cria o usuário admin, categorias e configurações padrão)
5. `npm run dev` e abra http://localhost:3000

## Publicar na Vercel
1. Envie o projeto para um repositório no GitHub e importe na Vercel.
2. Em Settings > Environment Variables, cadastre `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_USERNAME` e `ADMIN_PASSWORD`.
3. Rode `npm run db:migrate` e `npm run db:seed` uma vez do seu computador, apontando `DATABASE_URL` para o Neon de produção.
4. Faça o deploy.

## Login padrão
Usuário: valor de `ADMIN_USERNAME` (padrão `admin`). Senha: valor de `ADMIN_PASSWORD`.
Para trocar a senha do admin existente, altere `ADMIN_PASSWORD` e rode `RESET_ADMIN_PASSWORD=true npm run db:seed` (sem essa variável o seed mantém a senha atual).
# lx-events

## Usuários e permissões
- Em **Usuários** (só administrador) crie acessos com perfil **Administrador**, **Gerente** ou **Operador**.
- Cada perfil tem um padrão; marque "Personalizar" para escolher telas e ações item a item (ver vendas de todos, ver custos, cancelar vendas, bonificação...).
- Permissões são lidas do banco a cada requisição: alterar ou desativar um usuário vale na hora.
- Após atualizar: rode `npm run db:migrate` (migração 0002 adiciona o perfil Gerente e a coluna de permissões). Usuários existentes continuam como estavam.

## Teste de estresse (opcional)
`tests/stress.ts` roda as server actions reais contra um Postgres **local** (vendas simultâneas, fechamento de caixa, cancelamentos, permissões, login...).
1. Crie um banco de teste local e aplique as migrações de `drizzle/` (`psql -f`).
2. `DATABASE_URL=postgres://usuario@localhost:5432/pdv_teste SESSION_SECRET=uma-chave-longa-aqui npm run test:stress`
O teste **apaga as tabelas** e se recusa a rodar se o banco não for localhost.

## Backup
`npm run db:backup` gera `backups/AAAA-MM-DD_HH-MM-SS/`. Restauração: `npm run db:restore -- <pasta> --confirmo` (só em banco novo, migrado e vazio). Veja `docs/BACKUP-E-RECUPERACAO.md`.
