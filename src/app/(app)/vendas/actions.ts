"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { permOrThrow } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { applyMovement } from "@/lib/stock";

export async function cancelSaleAction(saleId: string, reason: string): Promise<ActionResult> {
  try {
    if (!z.string().uuid().safeParse(saleId).success) throw new AppError("Venda não encontrada.");
    if (reason.length > 300) throw new AppError("Motivo muito longo (máx. 300 caracteres).");
    const user = await permOrThrow("cancelar_vendas");
    if (reason.trim().length < 3) throw new AppError("Informe o motivo do cancelamento.");

    await db.transaction(async (tx) => {
      const [sale] = await tx.select().from(schema.sales).where(eq(schema.sales.id, saleId)).for("update");
      if (!sale) throw new AppError("Venda não encontrada.");
      // Sem "ver todas as vendas", só pode cancelar as próprias (evita cancelar por id de outra pessoa)
      if (!can(user, "ver_todas_vendas") && sale.createdBy !== user.id) throw new AppError("Venda não encontrada.");
      if (sale.status === "CANCELED") throw new AppError("Esta venda já foi cancelada.");

      if (sale.cashRegisterId) {
        // FOR SHARE: não deixa o caixa fechar no meio do cancelamento (o fechamento usa FOR UPDATE)
        const [cash] = await tx.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.id, sale.cashRegisterId)).for("share");
        if (cash?.status === "CLOSED") throw new AppError("O caixa desta venda já foi fechado. Não é possível cancelar.");
      }

      await tx
        .update(schema.sales)
        .set({ status: "CANCELED", canceledAt: new Date(), canceledBy: user.id, cancelReason: reason.trim() })
        .where(eq(schema.sales.id, saleId));

      const items = await tx.select().from(schema.saleItems).where(eq(schema.saleItems.saleId, saleId));
      items.sort((a, b) => a.productId.localeCompare(b.productId));
      for (const it of items) {
        await applyMovement(tx, {
          productId: it.productId,
          type: "SALE_CANCEL",
          delta: Number(it.quantity),
          userId: user.id,
          referenceId: saleId,
          notes: `Cancelamento da venda #${sale.saleNumber}: ${reason.trim()}`,
        });
      }
      await audit(user.id, "SALE_CANCEL", "sale", saleId, { number: sale.saleNumber, reason: reason.trim() }, tx);
    });

    revalidatePath("/vendas");
    revalidatePath("/pdv");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
