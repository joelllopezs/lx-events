"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { parseDecimal } from "@/lib/num";
import { registerSale, type SaleResult } from "@/lib/sale-core";

async function sessionOrThrow() {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  if (u.mustChangePassword) throw new AppError("Troque sua senha para continuar.");
  if (!can(u, "pdv")) throw new AppError("Você não tem permissão para usar o PDV.");
  return u;
}

export async function openCashAction(openingAmount: string): Promise<ActionResult> {
  try {
    const user = await sessionOrThrow();
    const amount = parseDecimal(openingAmount || "0");
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) throw new AppError("Valor inicial inválido.");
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
        // múltiplos de 0,001 (mesma precisão do banco); impede 0,0004 virar item de graça
        quantity: z.number().min(0.001, "Quantidade mínima: 0,001.").max(9999, "Quantidade máxima: 9.999.")
          .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, "Quantidade com casas decimais demais."),
      }),
    )
    .min(1, "O carrinho está vazio."),
  // Bonificação e degustação valem para a venda inteira (escolhidas junto da forma de pagamento)
  saleMode: z.enum(["NORMAL", "BONUS", "TASTING"]).default("NORMAL"),
  discount: z.number().min(0).max(1_000_000, "Desconto inválido.").default(0),
  paymentMethod: z.enum(["CASH", "PIX", "CREDIT", "DEBIT"]).nullable(),
  amountReceived: z.number().min(0).max(1_000_000, "Valor recebido inválido.").nullable().optional(),
});

export type { SaleResult };

export async function createSaleAction(input: unknown): Promise<ActionResult<SaleResult>> {
  let key = "";
  let userIdForDup = "";
  try {
    const user = await sessionOrThrow();
    userIdForDup = user.id;
    const parsed = saleSchema.safeParse(input);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message);
    const d = parsed.data;
    key = d.idempotencyKey;

    // Clique repetido / reenvio: devolve a venda já registrada com essa chave
    const dup = await findByKey(key, user.id);
    if (dup) return { ok: true, data: dup };

    const data = await db.transaction((tx) =>
      registerSale(tx, {
        userId: user.id,
        canBonus: can(user, "dar_bonificacao"),
        key,
        items: d.items,
        mode: d.saleMode,
        discount: d.discount,
        method: d.paymentMethod,
        amountReceived: d.amountReceived,
      }),
    );

    revalidatePath("/pdv");
    return { ok: true, data };
  } catch (e) {
    // Corrida de dois cliques simultâneos: o índice único barrou o segundo
    if (key) {
      const dup = await findByKey(key, userIdForDup).catch(() => null);
      if (dup) return { ok: true, data: dup };
    }
    return fail(e);
  }
}

async function findByKey(key: string, userId: string): Promise<SaleResult | null> {
  const [s] = await db.select().from(schema.sales).where(and(eq(schema.sales.idempotencyKey, key), eq(schema.sales.createdBy, userId)));
  if (!s) return null;
  return {
    id: s.id,
    saleNumber: s.saleNumber,
    total: Number(s.total),
    change: s.changeAmount === null ? null : Number(s.changeAmount),
    duplicate: true,
  };
}
