# V7 — Operação e confiabilidade

Nenhuma tela nova para o usuário final. Esta versão prepara o sistema para ser **vendido e mantido**: validar antes de entregar, saber quando algo quebra, nunca perder dados e testar sozinho a cada mudança.

## O que entrou

| Item | O que é | Onde |
|---|---|---|
| **Roteiro de ensaio de campo** | Checklist de ~60 testes com 2–3 aparelhos reais (caixa, impressão, simultaneidade, queda de internet, comandas, backup) e critérios de aprovação | `docs/ENSAIO-DE-CAMPO.md` |
| **Backup próprio** | `npm run db:backup` exporta o banco (foto consistente de um instante) para uma pasta com checksums, **sem precisar de `pg_dump`** | `scripts/backup.ts`, `docs/BACKUP-E-RECUPERACAO.md` |
| **Restauração segura** | `npm run db:restore -- <pasta> --confirmo`: só em banco novo, migrado e vazio; tudo ou nada; confere contagens; recusa arquivo adulterado | `scripts/restore.ts` |
| **Health check** | `GET /api/health` (público, sem dados) para monitores de disponibilidade; 200 se app e banco respondem, 503 caso contrário | `src/app/api/health/route.ts` |
| **Sentry opcional** | Com `SENTRY_DSN`, erros inesperados chegam por e-mail. **Sem** cookies, cabeçalhos, corpo, URL com parâmetros, IP ou dados do usuário | `src/instrumentation.ts`, `src/lib/sentry-options.ts`, `docs/MONITORAMENTO.md` |
| **Telas de erro** | "Algo deu errado nesta tela" com botão para tentar de novo; o erro é registrado | `src/app/(app)/error.tsx`, `src/app/global-error.tsx` |
| **CI no GitHub** | A cada push/PR: migrações do zero, tipos, testes de estresse, teste de backup e build, num Postgres descartável | `.github/workflows/ci.yml` |
| **`.env.example`** | Modelo das variáveis de ambiente (faltava, embora o README o citasse) | `.env.example` |

## Testes
115 no total: 105 de estresse (`npm run test:stress`, +7 novos: health check e privacidade do Sentry) e 10 de backup (`npm run test:backup`).

- **Privacidade do Sentry:** o teste monta um erro com cookie, senha, token, e-mail e IP e confere que **nada** disso sai. Foi validado removendo a proteção de propósito: o teste acusa o vazamento. (Nesta versão do SDK o padrão seria coletar cookies e cabeçalhos, por isso a configuração explícita.)
- **Backup:** faz backup, restaura em um banco novo e compara **tabela por tabela** (contagem + hash do conteúdo); confere que o contador do número da venda continua do maior; recusa arquivo adulterado, banco com dados e banco sem migrações.
- **CI simulado:** os passos do workflow foram executados localmente a partir de um banco totalmente novo (migrações 0000 a 0003 do zero, testes e build).

## Descoberta importante (Neon)
No plano **gratuito** a janela de restauração é de apenas **6 horas** (Launch: até 7 dias; Scale: até 30). Para clientes pagantes use plano pago com janela de 7 dias **e** o backup próprio. Detalhes em `docs/BACKUP-E-RECUPERACAO.md`.

## Limites
- O workflow do GitHub Actions foi validado por sintaxe e por simulação local dos passos, **mas ainda não rodou no GitHub**: confira a aba *Actions* após o primeiro push.
- O backup agendado depende do computador ligado (Windows). Para algo totalmente automático, o próximo passo seria rodar o backup num serviço na nuvem.
- O Sentry exige Node 20.19 ou superior (`engines` no `package.json`). Sem `SENTRY_DSN` ele nem é carregado.
- Se a conexão cair no meio de uma venda e a venda já tiver sido gravada, **não altere o carrinho** antes de conferir em Vendas: a tentativa seguinte reaproveita a mesma chave e o servidor devolve a venda original.

## Como atualizar
1. Copie o código por cima.
2. **Rode `npm install`** (nova dependência `@sentry/nextjs`). Na Vercel isso é automático.
3. **Sem migração nova.**
4. Opcional: configure o monitor de disponibilidade e o `SENTRY_DSN` (`docs/MONITORAMENTO.md`); agende o backup (`docs/BACKUP-E-RECUPERACAO.md`).
5. Faça o ensaio de campo (`docs/ENSAIO-DE-CAMPO.md`) antes de entregar a um cliente.
