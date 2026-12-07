import "server-only";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { audit } from "./audit";
import { AppError } from "./errors";
import { round } from "./num";
import { applyMovement, getSetting, type Tx } from "./stock";

export type SaleMode = "NORMAL" | "BONUS" | "TASTING";
export type PayMethod = "CASH" | "PIX" | "CREDIT" | "DEBIT";
export type SaleResult = { id: string; saleNumber: number; total: number; change: number | null; duplicate: boolean };

export type RegisterSaleInput = {
  userId: string;
  canBonus: boolean;
  key: string;
  items: { productId: string; quantity: number; /** preço combinado (comanda); sem isso vale o preço atual do cadastro */ unitPrice?: number }[];
  mode: SaleMode;
  discount: number;
  method: PayMethod | null;
  amountReceived?: number | null;
  /** Taxa de serviço em % sobre (subtotal - desconto). 0 = sem taxa. */
  serviceFeePercent?: number;
  tabId?: string | null;
};

/**
 * Registra uma venda COMPLETA dentro da transação `tx`: valida caixa, trava produtos, calcula totais,
 * grava venda + itens + baixa de estoque + auditoria. É o único lugar que cria vendas
 * (PDV e fechamento de comanda), para as regras nunca divergirem.
 */
export async function registerSale(tx: Tx, p: RegisterSaleInput): Promise<SaleResult> {
  const [dbUser] = await tx.select().from(schema.users).where(eq(schema.users.id, p.userId));
  if (!dbUser || !dbUser.active) throw new AppError("Usuário inativo.");
  if (p.mode !== "NORMAL" && !p.canBonus) {
    throw new AppError(`Você não tem permissão para registrar ${p.mode === "BONUS" ? "bonificação" : "degustação"}.`);
  }
  const isBonus = p.mode === "BONUS";
  const isTasting = p.mode === "TASTING";

  // FOR SHARE: o fechamento do caixa (FOR UPDATE) espera as vendas em andamento e
  // nenhuma venda nova entra num caixa que está sendo fechado.
  const [cash] = await tx.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN")).for("share");
  if (!cash) throw new AppError("Não há caixa aberto. Abra o caixa para vender.");

  // Ordena por produto para evitar deadlock entre vendas simultâneas
  const items = [...p.items].sort((a, b) => a.productId.localeCompare(b.productId));

  const lines: { productId: string; qty: number; original: number; applied: number; total: number }[] = [];
  for (const it of items) {
    // FOR UPDATE já aqui: o INSERT em sale_items (FK) pegaria uma trava fraca no produto e duas vendas
    // simultâneas travariam uma à outra (deadlock) ao tentar atualizar o saldo depois.
    const [prod] = await tx.select().from(schema.products).where(eq(schema.products.id, it.productId)).for("update");
    if (!prod) throw new AppError("Produto não encontrado.");
    if (!prod.active) throw new AppError(`"${prod.name}" está inativo e não pode ser vendido.`);
    const original = it.unitPrice ?? Number(prod.salePrice);
    const applied = p.mode === "NORMAL" ? original : 0;
    lines.push({ productId: prod.id, qty: it.quantity, original, applied, total: round(applied * it.quantity) });
  }

  const subtotal = round(lines.reduce((s, l) => s + l.total, 0));
  const discount = round(p.discount);
  if (p.mode !== "NORMAL" && discount > 0) throw new AppError("Bonificação e degustação não aceitam desconto.");
  if (discount > 0) {
    if ((await getSetting(tx, "allow_discount")) !== "true") throw new AppError("Desconto não está habilitado.");
    if (discount > subtotal) throw new AppError("O desconto não pode ser maior que o subtotal.");
    if (discount === subtotal) throw new AppError("Desconto de 100% não é permitido. Use Bonificação ou Degustação.");
  }
  const pct = p.mode === "NORMAL" ? Math.min(Math.max(p.serviceFeePercent ?? 0, 0), 30) : 0;
  const serviceFee = round(((subtotal - discount) * pct) / 100);
  const total = round(subtotal - discount + serviceFee);

  let method = p.method;
  let received: number | null = null;
  let change: number | null = null;
  if (total > 0) {
    if (!method) throw new AppError("Selecione a forma de pagamento.");
    if (method === "CASH") {
      received = p.amountReceived ?? 0;
      if (received < total) throw new AppError("O valor recebido é menor que o total da venda.");
      change = round(received - total);
    }
  } else {
    method = null; // bonificação/degustação: nada a receber
  }

  const [sale] = await tx
    .insert(schema.sales)
    .values({
      idempotencyKey: p.key,
      cashRegisterId: cash.id,
      tabId: p.tabId ?? null,
      paymentMethod: method,
      subtotal: subtotal.toFixed(2),
      discount: discount.toFixed(2),
      serviceFee: serviceFee.toFixed(2),
      total: total.toFixed(2),
      amountReceived: received === null ? null : received.toFixed(2),
      changeAmount: change === null ? null : change.toFixed(2),
      createdBy: p.userId,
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
      userId: p.userId,
      referenceId: sale.id,
      notes: `${isBonus ? "Bonificação" : isTasting ? "Degustação" : "Venda"} #${sale.saleNumber}`,
    });
  }

  await audit(p.userId, "SALE_CREATE", "sale", sale.id, { number: sale.saleNumber, total, serviceFee, method, mode: p.mode, tabId: p.tabId ?? null }, tx);
  return { id: sale.id, saleNumber: sale.saleNumber, total, change, duplicate: false };
}
