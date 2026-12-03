// Converte "1.234,56" ou "12,5" ou "12.5" em número
export function parseDecimal(v: unknown): number {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim();
  if (!s) return 0;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  // só dígitos, sinal e um separador decimal: recusa "1e5", "0x10", "Infinity"
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(normalized)) return NaN;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}
export const round = (n: number, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
