// Carregado pelo Next ao iniciar o servidor.
// O Sentry só é carregado se SENTRY_DSN existir (sem DSN, nada dele roda nem pesa na inicialização).

export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  const { sentryOptions } = await import("./lib/sentry-options");
  Sentry.init(sentryOptions(dsn));
}

// Erros de renderização/rotas não tratados (páginas, route handlers)
export async function onRequestError(...args: Parameters<typeof import("@sentry/nextjs").captureRequestError>) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  return Sentry.captureRequestError(...args);
}
