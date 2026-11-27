# LX - EVENTS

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
Para trocar a senha, altere `ADMIN_PASSWORD` e rode `npm run db:seed` de novo.
# lx-events
