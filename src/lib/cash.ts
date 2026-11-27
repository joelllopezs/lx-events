import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { round } from "./num";
import type { Tx } from "./stock";

export type CashSummary = {
  opening: number;
  cash: number; pix: number; credit: number; debit: number;
  revenue: number; salesCount: number; canceledCount: number;
  bonusQty: number; bonusRef: number;
  tastingQty: number; tastingRef: number;
  cashGross: number; cashRefunds: number; expected: number;
};

/** Totais do caixa. Vendas canceladas não entram no faturamento; dinheiro esperado = inicial + recebido em dinheiro − estornos em dinheiro. */
export async function cashSummary(executor: Tx | typeof db, cashId: string, opening: number): Promise<CashSummary> {
  const s = schema.sales;
  const rows = await executor
    .select({
      method: s.paymentMethod,
      status: s.status,
      n: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${s.total}), 0)`,
    })
    .from(s)
    .where(eq(s.cashRegisterId, cashId))
    .groupBy(s.paymentMethod, s.status);

  const by = { CASH: 0, PIX: 0, CREDIT: 0, DEBIT: 0 } as Record<string, number>;
  let salesCount = 0, canceledCount = 0, cashGross = 0, cashRefunds = 0;
  for (const r of rows) {
    const t = Number(r.total);
    if (r.status === "COMPLETED") {
      salesCount += r.n;
      if (r.method) by[r.method] += t;
    } else {
      canceledCount += r.n;
    }
    if (r.method === "CASH") {
      cashGross += t;
      if (r.status === "CANCELED") cashRefunds += t;
    }
  }

  const [b] = await executor
    .select({
      qty: sql<string>`coalesce(sum(${schema.saleItems.quantity}), 0)`,
      ref: sql<string>`coalesce(sum(${schema.saleItems.quantity} * ${schema.saleItems.originalUnitPrice}), 0)`,
    })
    .from(schema.saleItems)
    .innerJoin(s, eq(schema.saleItems.saleId, s.id))
    .where(sql`${s.cashRegisterId} = ${cashId} AND ${s.status} = 'COMPLETED' AND ${schema.saleItems.isBonus}`);

  const [t] = await executor
    .select({
      qty: sql<string>`coalesce(sum(${schema.saleItems.quantity}), 0)`,
      ref: sql<string>`coalesce(sum(${schema.saleItems.quantity} * ${schema.saleItems.originalUnitPrice}), 0)`,
    })
    .from(schema.saleItems)
    .innerJoin(s, eq(schema.saleItems.saleId, s.id))
    .where(sql`${s.cashRegisterId} = ${cashId} AND ${s.status} = 'COMPLETED' AND ${schema.saleItems.isTasting}`);

  const revenue = round(by.CASH + by.PIX + by.CREDIT + by.DEBIT);
  return {
    opening,
    cash: round(by.CASH), pix: round(by.PIX), credit: round(by.CREDIT), debit: round(by.DEBIT),
    revenue, salesCount, canceledCount,
    bonusQty: Number(b.qty), bonusRef: round(Number(b.ref)),
    tastingQty: Number(t.qty), tastingRef: round(Number(t.ref)),
    cashGross: round(cashGross), cashRefunds: round(cashRefunds),
    expected: round(opening + cashGross - cashRefunds),
  };
}
