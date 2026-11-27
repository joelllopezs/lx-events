import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AppError } from "./errors";
import { round } from "./num";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type MovementType = (typeof schema.movementTypeEnum.enumValues)[number];

export async function getSetting(tx: Tx | typeof db, key: string, fallback = "false") {
  const [row] = await tx.select().from(schema.settings).where(eq(schema.settings.key, key));
  return row?.value ?? fallback;
}

/** Atualiza o saldo do produto e grava a movimentação. Deve rodar dentro de uma transação. */
export async function applyMovement(
  tx: Tx,
  p: { productId: string; type: MovementType; delta: number; userId: string; notes?: string | null; referenceId?: string | null },
) {
  // FOR UPDATE: trava a linha para vendas simultâneas não corromperem o saldo
  const [product] = await tx.select().from(schema.products).where(eq(schema.products.id, p.productId)).for("update");
  if (!product) throw new AppError("Produto não encontrado.");

  const prev = Number(product.stockQuantity);
  const next = round(prev + p.delta, 3);
  if (next < 0 && (await getSetting(tx, "allow_negative_stock")) !== "true") {
    throw new AppError(`Estoque insuficiente de "${product.name}" (disponível: ${prev}).`);
  }

  await tx
    .update(schema.products)
    .set({ stockQuantity: String(next), updatedAt: new Date() })
    .where(eq(schema.products.id, p.productId));

  await tx.insert(schema.stockMovements).values({
    productId: p.productId,
    movementType: p.type,
    quantity: String(round(p.delta, 3)),
    previousBalance: String(prev),
    newBalance: String(next),
    referenceId: p.referenceId ?? null,
    notes: p.notes ?? null,
    createdBy: p.userId,
  });
  return { previous: prev, next };
}
