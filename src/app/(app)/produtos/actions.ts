"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { fail, type ActionResult } from "@/lib/errors";
import { adminOrThrow } from "@/lib/guard";
import { parseDecimal } from "@/lib/num";
import { applyMovement } from "@/lib/stock";

const money = (label: string) =>
  z.preprocess(parseDecimal, z.number({ invalid_type_error: `${label} inválido.` }).min(0, `${label} não pode ser negativo.`));

const productSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Informe o nome do produto.").max(160),
  sku: z.string().trim().min(1, "Informe o código/SKU.").max(60),
  categoryId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(500).optional(),
  salePrice: money("Preço de venda"),
  costPrice: money("Custo"),
  minimumStock: money("Estoque mínimo"),
  initialStock: money("Estoque inicial").optional(),
  unit: z.string().trim().min(1).max(12).default("UN"),
  imageUrl: z.string().trim().url("URL da imagem inválida.").optional().or(z.literal("")),
});

export async function saveProductAction(input: Record<string, unknown>): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    const parsed = productSchema.safeParse({ ...input, categoryId: input.categoryId || null });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const d = parsed.data;

    await db.transaction(async (tx) => {
      const values = {
        name: d.name,
        sku: d.sku.toUpperCase(),
        categoryId: d.categoryId ?? null,
        description: d.description || null,
        salePrice: d.salePrice.toFixed(2),
        costPrice: d.costPrice.toFixed(4),
        minimumStock: String(d.minimumStock),
        unit: d.unit.toUpperCase(),
        imageUrl: d.imageUrl || null,
        updatedAt: new Date(),
      };
      if (d.id) {
        await tx.update(schema.products).set(values).where(eq(schema.products.id, d.id));
        await audit(user.id, "PRODUCT_UPDATE", "product", d.id);
      } else {
        const [p] = await tx.insert(schema.products).values(values).returning({ id: schema.products.id });
        if ((d.initialStock ?? 0) > 0) {
          await applyMovement(tx, { productId: p.id, type: "MANUAL_IN", delta: d.initialStock!, userId: user.id, notes: "Estoque inicial" });
        }
        await audit(user.id, "PRODUCT_CREATE", "product", p.id, { name: d.name });
      }
    });
    revalidatePath("/produtos");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleProductAction(id: string, active: boolean): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    await db.update(schema.products).set({ active, updatedAt: new Date() }).where(eq(schema.products.id, id));
    await audit(user.id, active ? "PRODUCT_ACTIVATE" : "PRODUCT_DEACTIVATE", "product", id);
    revalidatePath("/produtos");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createCategoryAction(name: string): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    const n = name.trim();
    if (n.length < 2) return { ok: false, error: "Informe o nome da categoria." };
    const [c] = await db.insert(schema.categories).values({ name: n }).returning({ id: schema.categories.id });
    await audit(user.id, "CATEGORY_CREATE", "category", c.id, { name: n });
    revalidatePath("/produtos");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleCategoryAction(id: string, active: boolean): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    await db.update(schema.categories).set({ active }).where(eq(schema.categories.id, id));
    await audit(user.id, "CATEGORY_TOGGLE", "category", id, { active });
    revalidatePath("/produtos");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
