import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { cashSummary, type CashSummary } from "@/lib/cash";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/session";

const TZ = "America/Sao_Paulo";
const { sales: S, saleItems: I, products: P, categories: C, users: U } = schema;

export const PERIODS = {
  hoje: { label: "Hoje", days: 1 },
  "7d": { label: "7 dias", days: 7 },
  "30d": { label: "30 dias", days: 30 },
  mes: { label: "Mês atual", days: 0 },
} as const;
export type PeriodKey = keyof typeof PERIODS;
export const parsePeriod = (v?: string): PeriodKey => (v && v in PERIODS ? (v as PeriodKey) : "7d");

/* ---------- datas (sempre no dia local de São Paulo) ---------- */
const todayStr = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const startOf = (s: string) => new Date(`${s}T00:00:00-03:00`);
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

function ranges(key: PeriodKey) {
  const to = todayStr();
  const from = key === "mes" ? `${to.slice(0, 8)}01` : addDays(to, -(PERIODS[key].days - 1));
  const n = diffDays(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(n - 1));
  return { from, to, n, prevFrom, prevTo };
}

/* ---------- consultas ---------- */
export type Totals = { count: number; revenue: number; discount: number };

export async function getDashboard(user: SessionUser, key: PeriodKey) {
  const admin = can(user, "ver_todas_vendas");
  const showExtras = can(user, "ver_custos");
  const r = ranges(key);
  const scope = admin ? undefined : eq(S.createdBy, user.id);
  const done = (from: string, to: string) =>
    and(eq(S.status, "COMPLETED"), gte(S.createdAt, startOf(from)), lt(S.createdAt, startOf(addDays(to, 1))), scope);
  const cur = done(r.from, r.to);

  const dayExpr = sql<string>`to_char(${S.createdAt} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')`;
  const hourExpr = sql<number>`extract(hour from ${S.createdAt} AT TIME ZONE 'America/Sao_Paulo')::int`;

  const totalsOf = async (where: ReturnType<typeof done>): Promise<Totals> => {
    const [t] = await db
      .select({
        count: sql<number>`count(*)::int`,
        revenue: sql<string>`coalesce(sum(${S.total}), 0)`,
        discount: sql<string>`coalesce(sum(${S.discount}), 0)`,
      })
      .from(S)
      .where(where);
    return { count: t.count, revenue: Number(t.revenue), discount: Number(t.discount) };
  };

  const [
    totals, prevTotals, canceled, bonus, daily, hourly, payments, topProducts, byCategory,
    recent, openCash, extra,
  ] = await Promise.all([
    totalsOf(cur),
    totalsOf(done(r.prevFrom, r.prevTo)),
    db
      .select({ n: sql<number>`count(*)::int`, v: sql<string>`coalesce(sum(${S.total}), 0)` })
      .from(S)
      .where(and(eq(S.status, "CANCELED"), gte(S.createdAt, startOf(r.from)), lt(S.createdAt, startOf(addDays(r.to, 1))), scope))
      .then(([x]) => ({ count: x.n, value: Number(x.v) })),
    db
      .select({
        qty: sql<string>`coalesce(sum(${I.quantity}), 0)`,
        ref: sql<string>`coalesce(sum(${I.quantity} * ${I.originalUnitPrice}), 0)`,
      })
      .from(I)
      .innerJoin(S, eq(I.saleId, S.id))
      .where(and(cur, eq(I.isBonus, true)))
      .then(([x]) => ({ qty: Number(x.qty), ref: Number(x.ref) })),
    db
      .select({ day: dayExpr, total: sql<string>`sum(${S.total})`, n: sql<number>`count(*)::int` })
      .from(S)
      .where(cur)
      .groupBy(dayExpr),
    db
      .select({ hour: hourExpr, total: sql<string>`sum(${S.total})`, n: sql<number>`count(*)::int` })
      .from(S)
      .where(cur)
      .groupBy(hourExpr),
    db
      .select({ method: S.paymentMethod, total: sql<string>`sum(${S.total})`, n: sql<number>`count(*)::int` })
      .from(S)
      .where(cur)
      .groupBy(S.paymentMethod),
    db
      .select({
        id: P.id,
        name: P.name,
        qty: sql<string>`sum(${I.quantity})`,
        total: sql<string>`sum(${I.total})`,
      })
      .from(I)
      .innerJoin(S, eq(I.saleId, S.id))
      .innerJoin(P, eq(I.productId, P.id))
      .where(and(cur, eq(I.isBonus, false), eq(I.isTasting, false)))
      .groupBy(P.id, P.name)
      .orderBy(desc(sql`sum(${I.total})`))
      .limit(6),
    db
      .select({ name: sql<string>`coalesce(${C.name}, 'Sem categoria')`, total: sql<string>`sum(${I.total})` })
      .from(I)
      .innerJoin(S, eq(I.saleId, S.id))
      .innerJoin(P, eq(I.productId, P.id))
      .leftJoin(C, eq(P.categoryId, C.id))
      .where(and(cur, eq(I.isBonus, false), eq(I.isTasting, false)))
      .groupBy(C.name)
      .orderBy(desc(sql`sum(${I.total})`))
      .limit(6),
    db
      .select({ id: S.id, number: S.saleNumber, total: S.total, method: S.paymentMethod, at: S.createdAt, status: S.status, user: U.name })
      .from(S)
      .leftJoin(U, eq(S.createdBy, U.id))
      .where(scope)
      .orderBy(desc(S.createdAt))
      .limit(8),
    db
      .select()
      .from(schema.cashRegisters)
      .where(eq(schema.cashRegisters.status, "OPEN"))
      .then(async ([c]): Promise<{ openedAt: Date; opening: number; summary: CashSummary } | null> =>
        c ? { openedAt: c.openedAt, opening: Number(c.openingAmount), summary: await cashSummary(db, c.id, Number(c.openingAmount)) } : null,
      ),
    showExtras ? getAdminExtras(cur) : Promise.resolve(null),
  ]);

  // Série diária sem buracos (dias sem venda aparecem com zero)
  const map = new Map(daily.map((d) => [d.day, d]));
  const series = Array.from({ length: r.n }, (_, i) => {
    const day = addDays(r.from, i);
    const d = map.get(day);
    return { day, total: d ? Number(d.total) : 0, count: d?.n ?? 0 };
  });

  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, total: Number(byHour.get(h)?.total ?? 0), count: byHour.get(h)?.n ?? 0 }));

  return {
    admin, range: r, totals, prevTotals, canceled, bonus, series, hours,
    payments: payments.map((p) => ({ method: p.method ?? "—", total: Number(p.total), count: p.n })).sort((a, b) => b.total - a.total),
    topProducts: topProducts.map((p) => ({ ...p, qty: Number(p.qty), total: Number(p.total) })),
    byCategory: byCategory.map((c) => ({ name: c.name, total: Number(c.total) })),
    recent,
    openCash,
    extra,
  };
}

/** Só para administradores: custo/lucro, estoque baixo, valor em estoque e ranking de operadores. */
async function getAdminExtras(cur: ReturnType<typeof and>) {
  const [cost, lowCount, low, stockValue, operators] = await Promise.all([
    db
      .select({ v: sql<string>`coalesce(sum(${I.quantity} * ${P.costPrice}), 0)` })
      .from(I)
      .innerJoin(S, eq(I.saleId, S.id))
      .innerJoin(P, eq(I.productId, P.id))
      .where(cur)
      .then(([x]) => Number(x.v)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(P)
      .where(and(eq(P.active, true), sql`${P.stockQuantity} <= ${P.minimumStock}`))
      .then(([x]) => x.n),
    db
      .select({ id: P.id, name: P.name, stock: P.stockQuantity, min: P.minimumStock, unit: P.unit })
      .from(P)
      .where(and(eq(P.active, true), sql`${P.stockQuantity} <= ${P.minimumStock}`))
      .orderBy(sql`${P.stockQuantity} - ${P.minimumStock}`)
      .limit(6),
    db
      .select({ v: sql<string>`coalesce(sum(greatest(${P.stockQuantity}, 0) * ${P.costPrice}), 0)` })
      .from(P)
      .where(eq(P.active, true))
      .then(([x]) => Number(x.v)),
    db
      .select({ name: sql<string>`coalesce(${U.name}, '—')`, total: sql<string>`sum(${S.total})`, n: sql<number>`count(*)::int` })
      .from(S)
      .leftJoin(U, eq(S.createdBy, U.id))
      .where(cur)
      .groupBy(U.name)
      .orderBy(desc(sql`sum(${S.total})`))
      .limit(5),
  ]);
  return {
    cost, lowCount, stockValue,
    low: low.map((p) => ({ ...p, stock: Number(p.stock), min: Number(p.min) })),
    operators: operators.map((o) => ({ name: o.name, total: Number(o.total), count: o.n })),
  };
}
