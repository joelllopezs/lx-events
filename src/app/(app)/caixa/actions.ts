"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { cashSummary } from "@/lib/cash";
import { permOrThrow } from "@/lib/guard";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { parseDecimal, round } from "@/lib/num";

export async function closeCashAction(countedText: string, notes: string): Promise<ActionResult> {
  try {
    const user = await permOrThrow("caixa");
    if (notes.length > 500) throw new AppError("Observação muito longa (máx. 500).");
    const counted = parseDecimal(countedText);
    if (!Number.isFinite(counted) || counted < 0 || counted > 10_000_000) throw new AppError("Informe o valor contado em dinheiro.");

    await db.transaction(async (tx) => {
      const [cash] = await tx.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN")).for("update");
      if (!cash) throw new AppError("Não há caixa aberto (ou ele já foi fechado).");

      const summary = await cashSummary(tx, cash.id, Number(cash.openingAmount));
      const difference = round(counted - summary.expected);

      await tx
        .update(schema.cashRegisters)
        .set({
          status: "CLOSED",
          closedBy: user.id,
          closedAt: new Date(),
          countedAmount: counted.toFixed(2),
          expectedAmount: summary.expected.toFixed(2),
          difference: difference.toFixed(2),
          closingSummary: summary,
          notes: notes.trim() || null,
        })
        .where(eq(schema.cashRegisters.id, cash.id));
      await audit(user.id, "CASH_CLOSE", "cash_register", cash.id, { counted, expected: summary.expected, difference }, tx);
    });

    revalidatePath("/caixa");
    revalidatePath("/pdv");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
