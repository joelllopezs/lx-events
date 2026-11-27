"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { parseDecimal, round } from "@/lib/num";
import { applyMovement, getSetting } from "@/lib/stock";

async function sessionOrThrow() {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  return u;
}

export async function openCashAction(openingAmount: string): Promise<ActionResult> {
  try {
    const user = await sessionOrThrow();
    const amount = parseDecimal(openingAmount || "0");
    if (!Number.isFinite(amount) || amount < 0) throw new AppError("Valor inicial inválido.");
    const [open] = await db.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN"));
    if (open) throw new AppError("Já existe um caixa aberto.");
    const [c] = await db
      .insert(schema.cashRegisters)
      .values({ openedBy: user.id, openingAmount: amount.toFixed(2) })
      .returning({ id: schema.cashRegisters.id });
    await audit(user.id, "CASH_OPEN", "cash_register", c.id, { amount });
    revalidatePath("/pdv");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const saleSchema = z.object({
  idempotencyKey: z.string().min(8).max(80),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive().max(9999),
      }),
    )
    .min(1, "O carrinho está vazio."),
  // Bonificação e degustação valem para a venda inteira (escolhidas junto da forma de pagamento)
  saleMode: z.enum(["NORMAL", "BONUS", "TASTING"]).default("NORMAL"),
  discount: z.number().min(0).default(0),
  paymentMethod: z.enum(["CASH", "PIX", "CREDIT", "DEBIT"]).nullable(),
  amountReceived: z.number().min(0).nullable().optional(),
});

export type SaleResult = { id: string; saleNumber: number; total: number; change: number | null; duplicate: boolean };

export async function createSaleAction(input: unknown): Promise<ActionResult<SaleResult>> {
  let key = "";
  try {
    const user = await sessionOrThrow();
    const parsed = saleSchema.safeParse(input);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message);
    const d = parsed.data;
    key = d.idempotencyKey;

    // Clique repetido / reenvio: devolve a venda já registrada com essa chave
    const dup = await findByKey(key);
    if (dup) return { ok: true, data: dup };

    const data = await db.transaction(async (tx) => {
      const [dbUser] = await tx.select().from(schema.users).where(eq(schema.users.id, user.id));
      if (!dbUser || !dbUser.active) throw new AppError("Usuário inativo.");
      const canBonus = dbUser.role === "ADMIN" || dbUser.canGiveBonus;
      if (d.saleMode !== "NORMAL" && !canBonus) {
        throw new AppError(`Você não tem permissão para registrar ${d.saleMode === "BONUS" ? "bonificação" : "degustação"}.`);
      }
      const isBonus = d.saleMode === "BONUS";
      const isTasting = d.saleMode === "TASTING";

      const [cash] = await tx.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN"));
      if (!cash) throw new AppError("Não há caixa aberto. Abra o caixa para vender.");

      // Ordena por produto para evitar deadlock entre vendas simultâneas
      const items = [...d.items].sort((a, b) => a.productId.localeCompare(b.productId));

      const lines: { productId: string; name: string; qty: number; original: number; applied: number; total: number }[] = [];
      for (const it of items) {
        const [p] = await tx.select().from(schema.products).where(eq(schema.products.id, it.productId));
        if (!p) throw new AppError("Produto não encontrado.");
        if (!p.active) throw new AppError(`"${p.name}" está inativo e não pode ser vendido.`);
        const original = Number(p.salePrice);
        const applied = d.saleMode === "NORMAL" ? original : 0;
        lines.push({ productId: p.id, name: p.name, qty: it.quantity, original, applied, total: round(applied * it.quantity) });
      }

      const subtotal = round(lines.reduce((s, l) => s + l.total, 0));
      let discount = round(d.discount);
      if (d.saleMode !== "NORMAL" && discount > 0) throw new AppError("Bonificação e degustação não aceitam desconto.");
      if (discount > 0) {
        if ((await getSetting(tx, "allow_discount")) !== "true") throw new AppError("Desconto não está habilitado.");
        if (discount > subtotal) throw new AppError("O desconto não pode ser maior que o subtotal.");
      }
      const total = round(subtotal - discount);

      let method = d.paymentMethod;
      let received: number | null = null;
      let change: number | null = null;
      if (total > 0) {
        if (!method) throw new AppError("Selecione a forma de pagamento.");
        if (method === "CASH") {
          received = d.amountReceived ?? 0;
          if (received < total) throw new AppError("O valor recebido é menor que o total da venda.");
          change = round(received - total);
        }
      } else {
        method = null; // bonificação/degustação: nada a receber
      }

      const [sale] = await tx
        .insert(schema.sales)
        .values({
          idempotencyKey: key,
          cashRegisterId: cash.id,
          paymentMethod: method,
          subtotal: subtotal.toFixed(2),
          discount: discount.toFixed(2),
          total: total.toFixed(2),
          amountReceived: received === null ? null : received.toFixed(2),
          changeAmount: change === null ? null : change.toFixed(2),
          createdBy: user.id,
        })
        .returning({ id: schema.sales.id, saleNumber: schema.sales.saleNumber });

      await tx.insert(schema.saleItems).values(
        lines.map((l) => ({
          saleId: sale.id,
          productId: l.productId,
          quantity: String(l.qty),
          originalUnitPrice: l.original.toFixed(2),
          appliedUnitPrice: l.applied.toFixed(2),
          total: l.total.toFixed(2),
          isBonus,
          isTasting,
        })),
      );

      for (const l of lines) {
        await applyMovement(tx, {
          productId: l.productId,
          type: isBonus ? "BONUS_OUT" : isTasting ? "TASTING_OUT" : "SALE_OUT",
          delta: -l.qty,
          userId: user.id,
          referenceId: sale.id,
          notes: `${isBonus ? "Bonificação" : isTasting ? "Degustação" : "Venda"} #${sale.saleNumber}`,
        });
      }

      await audit(user.id, "SALE_CREATE", "sale", sale.id, { number: sale.saleNumber, total, method, mode: d.saleMode });
      return { id: sale.id, saleNumber: sale.saleNumber, total, change, duplicate: false } satisfies SaleResult;
    });

    revalidatePath("/pdv");
    return { ok: true, data };
  } catch (e) {
    // Corrida de dois cliques simultâneos: o índice único barrou o segundo
    if (key) {
      const dup = await findByKey(key).catch(() => null);
      if (dup) return { ok: true, data: dup };
    }
    return fail(e);
  }
}

async function findByKey(key: string): Promise<SaleResult | null> {
  const [s] = await db.select().from(schema.sales).where(eq(schema.sales.idempotencyKey, key));
  if (!s) return null;
  return {
    id: s.id,
    saleNumber: s.saleNumber,
    total: Number(s.total),
    change: s.changeAmount === null ? null : Number(s.changeAmount),
    duplicate: true,
  };
}
