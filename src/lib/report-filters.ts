// Filtros compartilhados entre as telas e a exportação: o arquivo exportado
// traz exatamente o mesmo conjunto de linhas que o usuário vê filtrado.
import { and, eq, exists, gte, ilike, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { dayRange, MOVEMENT_LABELS } from "./labels";
import { first, likeEscape } from "./params";
import { can } from "./permissions";
import type { SessionUser } from "./session";

export type SalesFilter = { q?: string; de?: string; ate?: string; status?: string };

export function salesWhere(user: SessionUser, f: SalesFilter) {
  const S = schema.sales;
  const { start, end } = dayRange(f.de, f.ate);
  const term = first(f.q)?.trim();
  const codeMatch = term && /^[#vV]?0*\d{1,9}$/.test(term) ? Number(term.replace(/\D/g, "")) : null;

  return and(
    can(user, "ver_todas_vendas") ? undefined : eq(S.createdBy, user.id),
    start ? gte(S.createdAt, start) : undefined,
    end ? lt(S.createdAt, end) : undefined,
    f.status === "COMPLETED" || f.status === "CANCELED" ? eq(S.status, f.status) : undefined,
    term
      ? or(
          codeMatch !== null ? eq(S.saleNumber, codeMatch) : undefined,
          exists(
            db
              .select({ x: sql`1` })
              .from(schema.saleItems)
              .innerJoin(schema.products, eq(schema.saleItems.productId, schema.products.id))
              .where(and(eq(schema.saleItems.saleId, S.id), ilike(schema.products.name, `%${likeEscape(term)}%`))),
          ),
        )
      : undefined,
  );
}

export type BonusFilter = { q?: string; de?: string; ate?: string };

/** Só bonificações de vendas concluídas (canceladas não contam). Exige JOIN de sale_items, sales e products. */
export function bonusWhere(user: SessionUser, f: BonusFilter) {
  const { saleItems: I, sales: S, products: P } = schema;
  const { start, end } = dayRange(f.de, f.ate);
  return and(
    eq(I.isBonus, true),
    eq(S.status, "COMPLETED"),
    can(user, "ver_todas_vendas") ? undefined : eq(S.createdBy, user.id),
    start ? gte(S.createdAt, start) : undefined,
    end ? lt(S.createdAt, end) : undefined,
    first(f.q)?.trim() ? ilike(P.name, `%${likeEscape(first(f.q)!.trim())}%`) : undefined,
  );
}

/** Estoque: apenas produtos ativos; "low" = saldo ≤ mínimo. */
export function stockWhere(f: { q?: string; low?: string }) {
  const P = schema.products;
  return and(
    eq(P.active, true),
    first(f.q) ? or(ilike(P.name, `%${likeEscape(first(f.q)!)}%`), ilike(P.sku, `%${likeEscape(first(f.q)!)}%`)) : undefined,
    f.low ? sql`${P.stockQuantity} <= ${P.minimumStock}` : undefined,
  );
}

export function productsWhere(q?: string) {
  const P = schema.products;
  const t = first(q);
  return t ? or(ilike(P.name, `%${likeEscape(t)}%`), ilike(P.sku, `%${likeEscape(t)}%`)) : undefined;
}

export function parseMovementType(tipo?: string) {
  return tipo && tipo in MOVEMENT_LABELS ? (tipo as keyof typeof MOVEMENT_LABELS) : undefined;
}

export function movementsWhere(f: { q?: string; tipo?: string }) {
  const validTipo = parseMovementType(f.tipo);
  return and(
    first(f.q) ? ilike(schema.products.name, `%${likeEscape(first(f.q)!)}%`) : undefined,
    validTipo ? sql`${schema.stockMovements.movementType} = ${validTipo}` : undefined,
  );
}
