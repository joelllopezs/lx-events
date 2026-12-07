import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { PAYMENT_LABELS } from "./labels";
import { can } from "./permissions";
import { RECEIPT_DEFAULTS, RECEIPT_KEYS, type ReceiptSettings } from "./receipt-config";
import type { SessionUser } from "./session";

export async function getReceiptSettings(): Promise<ReceiptSettings> {
  const keys = Object.values(RECEIPT_KEYS);
  const rows = await db.select().from(schema.settings).where(inArray(schema.settings.key, keys));
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const str = (k: string, d: string) => (m.has(k) ? (m.get(k) as string) : d);
  const D = RECEIPT_DEFAULTS;
  return {
    name: str(RECEIPT_KEYS.name, D.name).trim() || D.name,
    doc: str(RECEIPT_KEYS.doc, D.doc),
    address: str(RECEIPT_KEYS.address, D.address),
    phone: str(RECEIPT_KEYS.phone, D.phone),
    footer: str(RECEIPT_KEYS.footer, D.footer),
    width: str(RECEIPT_KEYS.width, D.width) === "58" ? "58" : "80",
    autoPrint: str(RECEIPT_KEYS.autoPrint, "false") === "true",
    showOperator: str(RECEIPT_KEYS.showOperator, "true") === "true",
  };
}

export type ReceiptItem = {
  name: string; unit: string; qty: number; unitPrice: number; total: number; kind: "SALE" | "BONUS" | "TASTING";
};
export type ReceiptSale = {
  id: string; number: number; createdAt: Date; status: "COMPLETED" | "CANCELED";
  canceledAt: Date | null; cancelReason: string | null;
  operator: string; method: string | null; methodLabel: string;
  subtotal: number; discount: number; serviceFee: number; total: number; received: number | null; change: number | null;
  tabLabel: string | null;
  items: ReceiptItem[];
};

/** Quem pode ver/imprimir: o autor da venda, ou quem tem "vendas" + "ver todas as vendas". */
export function canSeeSale(user: SessionUser, createdBy: string) {
  return createdBy === user.id || (can(user, "vendas") && can(user, "ver_todas_vendas"));
}

/** Carrega a venda para o recibo. Devolve null se não existir OU se o usuário não puder ver (não revela qual). */
export async function loadReceiptSale(user: SessionUser, saleId: string): Promise<ReceiptSale | null> {
  if (!/^[0-9a-f-]{36}$/i.test(saleId)) return null;
  const [s] = await db.select().from(schema.sales).where(eq(schema.sales.id, saleId));
  if (!s || !canSeeSale(user, s.createdBy)) return null;
  const [op] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, s.createdBy));
  const [tab] = s.tabId ? await db.select({ label: schema.tabs.label }).from(schema.tabs).where(eq(schema.tabs.id, s.tabId)) : [];
  const items = await db
    .select({ i: schema.saleItems, name: schema.products.name, unit: schema.products.unit })
    .from(schema.saleItems)
    .innerJoin(schema.products, eq(schema.products.id, schema.saleItems.productId))
    .where(eq(schema.saleItems.saleId, s.id))
    .orderBy(asc(schema.products.name));
  const all = items.map((x) => x.i);
  return {
    id: s.id, number: s.saleNumber, createdAt: s.createdAt, status: s.status,
    canceledAt: s.canceledAt, cancelReason: s.cancelReason, operator: op?.name ?? "—",
    method: s.paymentMethod,
    methodLabel: s.paymentMethod
      ? PAYMENT_LABELS[s.paymentMethod]
      : all.length > 0 && all.every((i) => i.isTasting) ? "Degustação (sem pagamento)" : "Bonificação (sem pagamento)",
    subtotal: Number(s.subtotal), discount: Number(s.discount), serviceFee: Number(s.serviceFee), total: Number(s.total),
    tabLabel: tab?.label ?? null,
    received: s.amountReceived === null ? null : Number(s.amountReceived),
    change: s.changeAmount === null ? null : Number(s.changeAmount),
    items: items.map(({ i, name, unit }) => ({
      name, unit, qty: Number(i.quantity), unitPrice: Number(i.appliedUnitPrice), total: Number(i.total),
      kind: i.isTasting ? "TASTING" : i.isBonus ? "BONUS" : "SALE",
    })),
  };
}

/** Venda de exemplo para o "recibo de teste" nas Configurações. */
export function sampleSale(operator: string): ReceiptSale {
  return {
    id: "teste", number: 123, createdAt: new Date(), status: "COMPLETED", canceledAt: null, cancelReason: null,
    operator, method: "CASH", methodLabel: "Dinheiro", subtotal: 27.5, discount: 2.5, serviceFee: 2.5, total: 27.5, received: 30, change: 2.5, tabLabel: "Mesa 5",
    items: [
      { name: "Café expresso", unit: "UN", qty: 2, unitPrice: 6, total: 12, kind: "SALE" },
      { name: "Pão de queijo", unit: "UN", qty: 3, unitPrice: 4.5, total: 13.5, kind: "SALE" },
      { name: "Água com gás", unit: "UN", qty: 1, unitPrice: 0, total: 0, kind: "BONUS" },
      { name: "Queijo minas", unit: "KG", qty: 0.25, unitPrice: 0, total: 0, kind: "TASTING" },
    ],
  };
}
