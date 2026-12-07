"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { AppError, fail, type ActionResult } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { round } from "@/lib/num";
import { registerSale, type SaleResult } from "@/lib/sale-core";
import { assertTabsAccess, mergeItems } from "@/lib/tabs";

async function who() {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  const settings = await assertTabsAccess(u);
  return { user: u, settings };
}
const uuid = z.string().uuid("Registro inválido.");
const parseId = (v: string) => { const r = uuid.safeParse(v); if (!r.success) throw new AppError("Registro inválido."); return r.data; };
const labelSchema = z.string().trim().min(1, "Informe o nome da comanda (ex.: Mesa 5).").max(40, "Nome muito longo (máx. 40).");
const DUP_LABEL = "Já existe uma comanda aberta com esse nome.";
const isDup = (e: unknown) => (e as { code?: string; cause?: { code?: string } })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";

/** Trava a comanda (e confere que ainda está aberta). share = lançar itens; update = fechar/cancelar/enviar. */
async function lockOpenTab(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], tabId: string, mode: "share" | "update") {
  const q = tx.select().from(schema.tabs).where(eq(schema.tabs.id, tabId));
  const [t] = await (mode === "share" ? q.for("share") : q.for("update"));
  if (!t) throw new AppError("Comanda não encontrada.");
  if (t.status !== "OPEN") throw new AppError(t.status === "CLOSED" ? "Esta comanda já foi fechada." : "Esta comanda foi cancelada.");
  return t;
}

export async function openTabAction(label: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { user } = await who();
    const l = labelSchema.parse(label);
    const [t] = await db.transaction(async (tx) => {
      const r = await tx.insert(schema.tabs).values({ label: l, openedBy: user.id }).returning({ id: schema.tabs.id });
      await audit(user.id, "TAB_OPEN", "tab", r[0].id, { label: l }, tx);
      return r;
    });
    revalidatePath("/comandas");
    return { ok: true, data: { id: t.id } };
  } catch (e) {
    if (isDup(e)) return { ok: false, error: DUP_LABEL };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    return fail(e);
  }
}

export async function renameTabAction(tabId: string, label: string): Promise<ActionResult> {
  try {
    const { user } = await who();
    const id = parseId(tabId);
    const l = labelSchema.parse(label);
    await db.transaction(async (tx) => {
      await lockOpenTab(tx, id, "update");
      await tx.update(schema.tabs).set({ label: l }).where(eq(schema.tabs.id, id));
      await audit(user.id, "TAB_RENAME", "tab", id, { label: l }, tx);
    });
    revalidatePath("/comandas");
    return { ok: true };
  } catch (e) {
    if (isDup(e)) return { ok: false, error: DUP_LABEL };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    return fail(e);
  }
}

const qtySchema = z.number().min(0.001, "Quantidade mínima: 0,001.").max(999, "Quantidade máxima: 999.")
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, "Quantidade com casas decimais demais.");

/** Lança um item. Se já existe uma linha AINDA NÃO ENVIADA do mesmo produto/preço, soma nela. */
export async function addItemAction(tabId: string, productId: string, quantity = 1): Promise<ActionResult> {
  try {
    const { user } = await who();
    const id = parseId(tabId);
    const pid = parseId(productId);
    const qty = qtySchema.parse(quantity);
    await db.transaction(async (tx) => {
      await lockOpenTab(tx, id, "share");
      const [p] = await tx.select().from(schema.products).where(eq(schema.products.id, pid));
      if (!p) throw new AppError("Produto não encontrado.");
      if (!p.active) throw new AppError(`"${p.name}" está inativo.`);
      const price = Number(p.salePrice).toFixed(2);
      const [same] = await tx
        .select()
        .from(schema.tabItems)
        .where(and(eq(schema.tabItems.tabId, id), eq(schema.tabItems.productId, pid), eq(schema.tabItems.unitPrice, price), isNull(schema.tabItems.sentAt)))
        .for("update");
      if (same) {
        await tx.update(schema.tabItems).set({ quantity: String(round(Number(same.quantity) + qty, 3)) }).where(eq(schema.tabItems.id, same.id));
      } else {
        await tx.insert(schema.tabItems).values({ tabId: id, productId: pid, quantity: String(qty), unitPrice: price, addedBy: user.id });
      }
    });
    revalidatePath(`/comandas/${id}`);
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    return fail(e);
  }
}

/**
 * Ajusta a quantidade de uma linha (delta +1 / -1).
 * - Aumentar uma linha JÁ ENVIADA cria uma linha nova (a cozinha só recebe o que é novo).
 * - Diminuir/remover o que já foi enviado exige "remover_itens_comanda".
 */
export async function changeItemAction(itemId: string, delta: number): Promise<ActionResult> {
  try {
    const { user } = await who();
    const iid = parseId(itemId);
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 999) throw new AppError("Quantidade inválida.");
    let tabId = "";
    await db.transaction(async (tx) => {
      const [it0] = await tx.select().from(schema.tabItems).where(eq(schema.tabItems.id, iid));
      if (!it0) throw new AppError("Item não encontrado.");
      tabId = it0.tabId;
      await lockOpenTab(tx, it0.tabId, delta > 0 ? "share" : "update");
      const [it] = await tx.select().from(schema.tabItems).where(eq(schema.tabItems.id, iid)).for("update");
      if (!it) throw new AppError("Item não encontrado.");
      const cur = Number(it.quantity);
      if (delta > 0) {
        const add = qtySchema.parse(delta);
        if (!it.sentAt) {
          await tx.update(schema.tabItems).set({ quantity: String(round(cur + add, 3)) }).where(eq(schema.tabItems.id, iid));
        } else {
          await tx.insert(schema.tabItems).values({ tabId: it.tabId, productId: it.productId, quantity: String(add), unitPrice: it.unitPrice, addedBy: user.id });
        }
        return;
      }
      if (it.sentAt && !can(user, "remover_itens_comanda")) throw new AppError("Item já enviado para a cozinha. Peça a um gerente para remover.");
      const next = round(cur + delta, 3);
      if (next <= 0) {
        await tx.delete(schema.tabItems).where(eq(schema.tabItems.id, iid));
      } else {
        await tx.update(schema.tabItems).set({ quantity: String(next) }).where(eq(schema.tabItems.id, iid));
      }
      if (it.sentAt) await audit(user.id, "TAB_ITEM_REMOVE", "tab", it.tabId, { productId: it.productId, removed: Math.min(-delta, cur) }, tx);
    });
    revalidatePath(`/comandas/${tabId}`);
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0].message };
    return fail(e);
  }
}

export async function removeItemAction(itemId: string): Promise<ActionResult> {
  try {
    const { user } = await who();
    const iid = parseId(itemId);
    let tabId = "";
    await db.transaction(async (tx) => {
      const [it0] = await tx.select().from(schema.tabItems).where(eq(schema.tabItems.id, iid));
      if (!it0) throw new AppError("Item não encontrado.");
      tabId = it0.tabId;
      await lockOpenTab(tx, it0.tabId, "update");
      const [it] = await tx.select().from(schema.tabItems).where(eq(schema.tabItems.id, iid)).for("update");
      if (!it) throw new AppError("Item não encontrado.");
      if (it.sentAt && !can(user, "remover_itens_comanda")) throw new AppError("Item já enviado para a cozinha. Peça a um gerente para remover.");
      await tx.delete(schema.tabItems).where(eq(schema.tabItems.id, iid));
      if (it.sentAt) await audit(user.id, "TAB_ITEM_REMOVE", "tab", it.tabId, { productId: it.productId, removed: Number(it.quantity) }, tx);
    });
    revalidatePath(`/comandas/${tabId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Marca os itens novos como enviados e devolve o lote para imprimir o pedido da cozinha. */
export async function sendToKitchenAction(tabId: string): Promise<ActionResult<{ batch: string; count: number }>> {
  try {
    const { user } = await who();
    const id = parseId(tabId);
    const batch = crypto.randomUUID();
    const count = await db.transaction(async (tx) => {
      await lockOpenTab(tx, id, "update");
      const r = await tx
        .update(schema.tabItems)
        .set({ sentAt: new Date(), sentBatch: batch })
        .where(and(eq(schema.tabItems.tabId, id), isNull(schema.tabItems.sentAt)))
        .returning({ id: schema.tabItems.id });
      if (r.length === 0) throw new AppError("Não há itens novos para enviar.");
      await audit(user.id, "TAB_SEND", "tab", id, { batch, items: r.length }, tx);
      return r.length;
    });
    revalidatePath(`/comandas/${id}`);
    return { ok: true, data: { batch, count } };
  } catch (e) {
    return fail(e);
  }
}

const closeSchema = z.object({
  paymentMethod: z.enum(["CASH", "PIX", "CREDIT", "DEBIT"]),
  amountReceived: z.number().min(0).max(1_000_000).nullable().optional(),
  discount: z.number().min(0).max(1_000_000).default(0),
  applyServiceFee: z.boolean().default(false),
});

/** Fecha a conta: vira UMA venda normal (mesmas regras de caixa, estoque e recibo do PDV). */
export async function closeTabAction(tabId: string, input: unknown): Promise<ActionResult<SaleResult>> {
  let id = "";
  try {
    const { user, settings } = await who();
    id = parseId(tabId);
    const parsed = closeSchema.safeParse(input);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message);
    const d = parsed.data;

    const data = await db.transaction(async (tx) => {
      await lockOpenTab(tx, id, "update");
      const rows = await tx.select().from(schema.tabItems).where(eq(schema.tabItems.tabId, id));
      if (rows.length === 0) throw new AppError("A comanda está vazia. Lance itens ou cancele a comanda.");
      const merged = mergeItems(rows.map((r) => ({ productId: r.productId, qty: Number(r.quantity), unitPrice: Number(r.unitPrice) })));

      const result = await registerSale(tx, {
        userId: user.id,
        canBonus: false,
        // Chave fixa por comanda: fechar duas vezes (clique duplo, dois garçons) gera uma venda só
        key: `tab:${id}`,
        items: merged.map((m) => ({ productId: m.productId, quantity: m.qty, unitPrice: m.unitPrice })),
        mode: "NORMAL",
        discount: d.discount,
        method: d.paymentMethod,
        amountReceived: d.amountReceived,
        serviceFeePercent: d.applyServiceFee ? settings.feePercent : 0,
        tabId: id,
      });
      await tx.update(schema.tabs).set({ status: "CLOSED", closedAt: new Date(), closedBy: user.id }).where(eq(schema.tabs.id, id));
      await audit(user.id, "TAB_CLOSE", "tab", id, { saleId: result.id, total: result.total }, tx);
      return result;
    });
    revalidatePath("/comandas");
    revalidatePath("/pdv");
    return { ok: true, data };
  } catch (e) {
    // Fechamento simultâneo: a outra requisição ganhou; devolve a venda que ela criou
    if (id) {
      const [s] = await db.select().from(schema.sales).where(and(eq(schema.sales.tabId, id), eq(schema.sales.createdBy, (await getSession())?.id ?? "")))
        .catch(() => []);
      if (s && (isDup(e) || (e instanceof AppError && /já foi fechada/.test(e.message)))) {
        return { ok: true, data: { id: s.id, saleNumber: s.saleNumber, total: Number(s.total), change: s.changeAmount === null ? null : Number(s.changeAmount), duplicate: true } };
      }
    }
    return fail(e);
  }
}

export async function cancelTabAction(tabId: string, reason: string): Promise<ActionResult> {
  try {
    const { user } = await who();
    const id = parseId(tabId);
    const why = reason.trim();
    if (why.length > 300) throw new AppError("Motivo muito longo (máx. 300).");
    await db.transaction(async (tx) => {
      await lockOpenTab(tx, id, "update");
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.tabItems).where(eq(schema.tabItems.tabId, id));
      if (n > 0) {
        if (!can(user, "remover_itens_comanda")) throw new AppError("A comanda tem itens. Peça a um gerente para cancelar.");
        if (!why) throw new AppError("Informe o motivo do cancelamento.");
      }
      await tx.update(schema.tabs).set({ status: "CANCELED", closedAt: new Date(), closedBy: user.id, cancelReason: why || null }).where(eq(schema.tabs.id, id));
      await audit(user.id, "TAB_CANCEL", "tab", id, { items: n, reason: why }, tx);
    });
    revalidatePath("/comandas");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
