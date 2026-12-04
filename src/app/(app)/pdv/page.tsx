import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getReceiptSettings } from "@/lib/receipt";
import { getSetting } from "@/lib/stock";
import { OpenCash } from "./open-cash";
import { Pos, type ProductVM } from "./pos";

export const dynamic = "force-dynamic";

export default async function PdvPage() {
  const user = await requirePermission("pdv");
  const [cash] = await db.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN"));
  if (!cash) return <OpenCash />;

  const [rows, cats, allowDiscount, allowNegative, [dbUser]] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.active, true)).orderBy(schema.products.name),
    db.select().from(schema.categories).where(eq(schema.categories.active, true)).orderBy(schema.categories.name),
    getSetting(db, "allow_discount"),
    getSetting(db, "allow_negative_stock"),
    db.select().from(schema.users).where(eq(schema.users.id, user.id)),
  ]);

  const products: ProductVM[] = rows.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.salePrice),
    stock: Number(p.stockQuantity),
    unit: p.unit,
    categoryId: p.categoryId,
    imageUrl: p.imageUrl,
  }));

  const receipt = await getReceiptSettings();

  return (
    <Pos
      products={products}
      categories={cats.map((c) => ({ id: c.id, name: c.name }))}
      allowDiscount={allowDiscount === "true"}
      allowNegative={allowNegative === "true"}
      canBonus={can(user, "dar_bonificacao")}
      autoPrint={receipt.autoPrint}
    />
  );
}
