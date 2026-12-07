import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getTabSettings, loadTabDetail } from "@/lib/tabs";
import { AutoRefresh } from "../auto-refresh";
import { TabView } from "./tab-view";

export const dynamic = "force-dynamic";

export default async function TabPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("comandas");
  const settings = await getTabSettings();
  if (!settings.enabled) notFound();
  const { id } = await params;
  const detail = await loadTabDetail(id);
  if (!detail) notFound();

  const [products, cats, [cash]] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.active, true)).orderBy(schema.products.name),
    db.select().from(schema.categories).where(eq(schema.categories.active, true)).orderBy(schema.categories.name),
    db.select({ id: schema.cashRegisters.id }).from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN")),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      {detail.tab.status === "OPEN" && <AutoRefresh seconds={20} />}
      <Link href="/comandas" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-stone-600 hover:underline"><ArrowLeft className="h-4 w-4" /> Todas as comandas</Link>
      <TabView
        tab={{ id: detail.tab.id, label: detail.tab.label, status: detail.tab.status }}
        items={detail.items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, qty: i.qty, unitPrice: i.unitPrice, total: i.total, sent: i.sent }))}
        sale={detail.sale}
        products={products.map((p) => ({ id: p.id, name: p.name, price: Number(p.salePrice), unit: p.unit, categoryId: p.categoryId }))}
        categories={cats.map((c) => ({ id: c.id, name: c.name }))}
        feePercent={settings.feePercent}
        allowDiscount={settings.allowDiscount}
        canRemoveSent={can(user, "remover_itens_comanda")}
        cashOpen={!!cash}
      />
    </div>
  );
}
