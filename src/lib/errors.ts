export class AppError extends Error {}

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof AppError) return { ok: false, error: e.message };
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") return { ok: false, error: "Já existe um registro com esse valor (nome ou código duplicado)." };
  console.error(e);
  return { ok: false, error: "Erro inesperado. Tente novamente." };
}
