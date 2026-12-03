// Parâmetros de URL chegam de fora: podem vir repetidos (?q=a&q=b => array), vazios ou absurdos.
type P = string | string[] | undefined;

export const first = (v: P): string | undefined => {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" ? s.slice(0, 200) : undefined;
};

/** Página válida: inteiro entre 1 e 100000. */
export const pageNum = (v: P): number => {
  const n = Math.floor(Number(first(v)));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 100_000) : 1;
};

/** Escapa % _ \\ para que o texto digitado seja buscado literalmente no ILIKE. */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

/** Normaliza todos os searchParams de uma página (arrays viram o primeiro valor). */
export function normalizeParams<T extends Record<string, unknown>>(sp: T): T {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(sp)) out[k] = first(sp[k] as P);
  return out as T;
}
