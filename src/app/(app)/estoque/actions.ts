"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { adminOrThrow } from "@/lib/guard";
import { parseDecimal, round } from "@/lib/num";
import { applyMovement } from "@/lib/stock";

export async function stockEntryAction(productId: string, quantity: string, notes: string): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    const qty = parseDecimal(quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new AppError("Informe uma quantidade maior que zero.");
    await db.transaction((tx) =>
      applyMovement(tx, { productId, type: "MANUAL_IN", delta: qty, userId: user.id, notes: notes.trim() || "Entrada manual" }),
    );
    await audit(user.id, "STOCK_ENTRY", "product", productId, { qty });
    revalidatePath("/estoque");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Ajuste por contagem: o usuário informa o saldo correto e o sistema calcula a diferença. */
export async function stockAdjustAction(productId: string, newBalance: string, notes: string): Promise<ActionResult> {
  try {
    const user = await adminOrThrow();
    const target = parseDecimal(newBalance);
    if (!Number.isFinite(target) || target < 0) throw new AppError("Informe um saldo válido (zero ou mais).");
    if (!notes.trim()) throw new AppError("Informe o motivo do ajuste.");
    await db.transaction(async (tx) => {
      const [p] = await tx.select().from(schema.products).where(eq(schema.products.id, productId)).for("update");
      if (!p) throw new AppError("Produto não encontrado.");
      const delta = round(target - Number(p.stockQuantity), 3);
      if (delta === 0) throw new AppError("O saldo informado é igual ao atual.");
      await applyMovement(tx, { productId, type: "ADJUSTMENT", delta, userId: user.id, notes: notes.trim() });
    });
    await audit(user.id, "STOCK_ADJUST", "product", productId, { target });
    revalidatePath("/estoque");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
