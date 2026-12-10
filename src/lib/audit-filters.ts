import "server-only";
import { and, eq, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import { schema } from "@/db";
import { AUDIT_ACTIONS } from "./audit-labels";
import { dayRange } from "./labels";
import { first, likeEscape } from "./params";

export type AuditFilters = { de?: string; ate?: string; acao?: string; usuario?: string; q?: string };

/** Filtros da tela e da exportação de auditoria (todos opcionais; valores inválidos são ignorados). */
export function auditWhere(f: AuditFilters) {
  const A = schema.auditLogs;
  const { start, end } = dayRange(first(f.de), first(f.ate));
  const acao = first(f.acao);
  const usuario = first(f.usuario);
  const q = first(f.q)?.trim();
  return and(
    start ? gte(A.createdAt, start) : undefined,
    end ? lt(A.createdAt, end) : undefined,
    acao && Object.prototype.hasOwnProperty.call(AUDIT_ACTIONS, acao) ? eq(A.action, acao) : undefined,
    usuario === "none" ? isNull(A.userId) : usuario && /^[0-9a-f-]{36}$/i.test(usuario) ? eq(A.userId, usuario) : undefined,
    q ? or(ilike(A.entityId, `%${likeEscape(q)}%`), ilike(sql`${A.details}::text`, `%${likeEscape(q)}%`), ilike(A.action, `%${likeEscape(q)}%`)) : undefined,
  );
}
