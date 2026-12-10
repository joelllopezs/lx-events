import "server-only";

/**
 * Registra erros inesperados. Sem SENTRY_DSN só escreve no console (comportamento antigo);
 * com SENTRY_DSN também envia ao Sentry. Nunca lança erro nem atrasa a resposta ao usuário.
 */
export function reportError(e: unknown, context?: Record<string, string>) {
  console.error(e);
  if (!process.env.SENTRY_DSN) return;
  void import("@sentry/nextjs")
    .then((Sentry) => Sentry.captureException(e, context ? { tags: context } : undefined))
    .catch(() => {});
}
