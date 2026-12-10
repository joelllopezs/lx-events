import type { NodeOptions } from "@sentry/node";

/** Opções do Sentry: só erros, e NENHUM dado de requisição/usuário (LGPD). Compartilhado com os testes. */
export function sentryOptions(dsn: string): NodeOptions {
  return {
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0, // só erros (sem desempenho/rastreamento)
    // Nesta versão do SDK o PADRÃO coleta cookies, cabeçalhos e corpo (o cookie de sessão iria junto).
    // Desligamos tudo: só a mensagem/pilha do erro é enviada.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    // Segunda barreira: remove qualquer dado de requisição que ainda sobrar
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.data;
        delete event.request.query_string;
      }
      delete event.user;
      return event;
    },
  };
}
