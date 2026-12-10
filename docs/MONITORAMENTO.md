# Monitoramento

Para saber de um problema **antes** do cliente ligar. Duas peças, ambas opcionais e gratuitas para começar.

## 1. O sistema está no ar? — `/api/health`

Endereço público, sem login: `https://SEU-SITE/api/health`

- Tudo certo: HTTP 200 e `{"status":"ok","db":"ok","ms":12}`.
- Banco fora do ar ou lento (mais de 4 s): HTTP 503 e `{"status":"error",...}`.
- Não revela nenhum dado do sistema (só os campos acima).

**Configurar um monitor de disponibilidade** (UptimeRobot, BetterStack, etc., planos gratuitos):
1. Crie um monitor do tipo **HTTP(s)** para `https://SEU-SITE/api/health`, intervalo de 5 minutos.
2. (Opcional) Monitor por palavra-chave: procurar `"status":"ok"`.
3. Ative o alerta por e-mail (ou WhatsApp/Telegram, se o serviço permitir) para você e para o cliente.

Isso pega: site fora do ar, deploy quebrado, banco do Neon indisponível ou lento.

## 2. Algo deu erro dentro do sistema? — Sentry (opcional)

O sistema já registra erros inesperados no log. Com o Sentry você recebe um **e-mail com o erro e a pilha** assim que acontece.

**Ligar**
1. Crie uma conta em sentry.io e um projeto do tipo **Next.js**. Copie o **DSN**.
2. Defina a variável de ambiente `SENTRY_DSN` com esse valor (Vercel → Settings → Environment Variables; e `.env.local` se quiser em desenvolvimento).
3. Publique de novo. Sem `SENTRY_DSN` nada do Sentry é carregado.
4. Em Sentry → *Alerts*, crie um alerta de e-mail para "novo erro".

**O que é enviado:** a mensagem e a pilha do erro, o ambiente e a versão do código. **Não é enviado:** cookies (incluindo a sessão), cabeçalhos, corpo das requisições, parâmetros da URL, IP, nome ou e-mail de usuário. Isso é garantido por configuração explícita e por **teste automatizado** (`T32f`), porque nesta versão do SDK o padrão seria coletar tudo.
Ressalva (LGPD): mensagens de erro do banco podem conter trechos de valores (por exemplo, "chave duplicada"). Considere isso na sua política de privacidade.

**Requisito:** Node 20.19 ou superior (a Vercel usa uma versão compatível por padrão).

**Erros no navegador:** quando uma tela quebra, o usuário vê "Algo deu errado nesta tela" com um botão "Tentar de novo", e o erro é registrado pelo servidor (só para usuário logado).

## 3. Rotina sugerida
- **Todo dia:** olhar o e-mail de alertas (disponibilidade + Sentry).
- **Toda semana:** conferir se o backup do dia está na pasta de backups.
- **Todo mês:** ensaio de restauração (ver `docs/BACKUP-E-RECUPERACAO.md`).
