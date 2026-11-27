// Tabelas exportáveis + CSV (compatível com o Excel em português: BOM UTF-8, separador ";", vírgula decimal).

export type ColType = "text" | "int" | "qty" | "money" | "date";
export type Cell = string | number | Date | null | undefined;
export type Column = { h: string; t?: ColType; w?: number };
export type Table = { name: string; columns: Column[]; rows: Cell[][] };

const TZ = "America/Sao_Paulo";
const dtf = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: false,
});

/** "27/11/2026 11:13" no horário de Brasília */
export function fmtDateCsv(d: Date): string {
  const p: Record<string, string> = {};
  for (const x of dtf.formatToParts(d)) p[x.type] = x.value;
  const hour = p.hour === "24" ? "00" : p.hour;
  return `${p.day}/${p.month}/${p.year} ${hour}:${p.minute}`;
}

/** Data de hoje (AAAA-MM-DD) no horário de Brasília, para nome de arquivo */
export function todayStamp(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function csvNumber(v: number, t?: ColType): string {
  if (!Number.isFinite(v)) return "";
  if (t === "money") return v.toFixed(4).replace(/0{1,2}$/, "").replace(".", ",");
  return String(Number(v.toFixed(4))).replace(".", ",");
}

function csvCell(v: Cell, t?: ColType): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return fmtDateCsv(v);
  if (typeof v === "number") return csvNumber(v, t);
  // Texto que começa com = + - @ vira fórmula no Excel: neutraliza (CSV injection)
  let s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  if (/[;"\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(table: Table): string {
  const head = table.columns.map((c) => csvCell(c.h)).join(";");
  const lines = table.rows.map((r) => table.columns.map((c, i) => csvCell(r[i], c.t)).join(";"));
  return "﻿" + [head, ...lines].join("\r\n") + "\r\n";
}
