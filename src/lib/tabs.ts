import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AppError } from "./errors";
import { can } from "./permissions";
import { round } from "./num";
import { getSetting } from "./stock";
import type { SessionUser } from "./session";

export type TabSettings = { enabled: boolean; feePercent: number; allowDiscount: boolean };

export async function getTabSettings(): Promise<TabSettings> {
  const [enabled, fee, disc] = await Promise.all([
    getSetting(db, "tabs_enabled"),
    getSetting(db, "service_fee_percent", "0"),
    getSetting(db, "allow_discount"),
  ]);
  const pct = Number(fee);
  return {
    enabled: enabled === "true",
    feePercent: Number.isFinite(pct) ? Math.min(Math.max(pct, 0), 30) : 0,
    allowDiscount: disc === "true",
  };
}

/** Exige o recurso ligado + permissão "comandas". Usado por telas e ações. */
export async function assertTabsAccess(user: SessionUser): Promise<TabSettings> {
  if (user.mustChangePassword) throw new AppError("Troque sua senha para continuar.");
  if (!can(user, "comandas")) throw new AppError("Você não tem permissão para usar comandas.");
  const s = await getTabSettings();
  if (!s.enabled) throw new AppError("As comandas estão desativadas. Peça ao administrador para ativar em Configurações.");
  return s;
}

export type TabItemVM = {
  id: string; productId: string; name: string; unit: string; qty: number; unitPrice: number; total: number;
  sent: boolean; sentBatch: string | null; addedAt: Date;
};

export async function listOpenTabs() {
  const rows = await db
    .select({
      t: schema.tabs,
      opener: schema.users.name,
      count: sql<number>`coalesce((select count(*) from ${schema.tabItems} i where i.tab_id = ${schema.tabs.id}), 0)::int`,
      total: sql<string>`coalesce((select sum(i.quantity * i.unit_price) from ${schema.tabItems} i where i.tab_id = ${schema.tabs.id}), 0)::text`,
      unsent: sql<number>`coalesce((select count(*) from ${schema.tabItems} i where i.tab_id = ${schema.tabs.id} and i.sent_at is null), 0)::int`,
    })
    .from(schema.tabs)
    .innerJoin(schema.users, eq(schema.users.id, schema.tabs.openedBy))
    .where(eq(schema.tabs.status, "OPEN"))
    .orderBy(asc(schema.tabs.openedAt));
  return rows.map((r) => ({ id: r.t.id, label: r.t.label, openedAt: r.t.openedAt, opener: r.opener, count: r.count, unsent: r.unsent, total: round(Number(r.total)) }));
}

export async function loadTabDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [t] = await db.select().from(schema.tabs).where(eq(schema.tabs.id, id));
  if (!t) return null;
  const rows = await db
    .select({ i: schema.tabItems, name: schema.products.name, unit: schema.products.unit })
    .from(schema.tabItems)
    .innerJoin(schema.products, eq(schema.products.id, schema.tabItems.productId))
    .where(eq(schema.tabItems.tabId, id))
    .orderBy(asc(schema.tabItems.addedAt), asc(schema.tabItems.id));
  const items: TabItemVM[] = rows.map(({ i, name, unit }) => ({
    id: i.id, productId: i.productId, name, unit, qty: Number(i.quantity), unitPrice: Number(i.unitPrice),
    total: round(Number(i.quantity) * Number(i.unitPrice)), sent: !!i.sentAt, sentBatch: i.sentBatch, addedAt: i.addedAt,
  }));
  const [saleRow] = t.status === "CLOSED"
    ? await db.select({ id: schema.sales.id, number: schema.sales.saleNumber }).from(schema.sales).where(eq(schema.sales.tabId, id)).orderBy(desc(schema.sales.createdAt)).limit(1)
    : [];
  return { tab: t, items, subtotal: round(items.reduce((s, i) => s + i.total, 0)), sale: saleRow ?? null };
}

/** Junta linhas do mesmo produto e preço (conta e fechamento ficam mais limpos). */
export function mergeItems<T extends { productId: string; qty: number; unitPrice: number }>(items: T[]) {
  const m = new Map<string, T>();
  for (const it of items) {
    const k = `${it.productId}|${it.unitPrice}`;
    const cur = m.get(k);
    if (cur) m.set(k, { ...cur, qty: round(cur.qty + it.qty, 3) });
    else m.set(k, { ...it });
  }
  return [...m.values()];
}

export const feeFor = (subtotal: number, discount: number, percent: number) => round(((subtotal - discount) * Math.min(Math.max(percent, 0), 30)) / 100);
