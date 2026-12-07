"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { fail, type ActionResult } from "@/lib/errors";
import { permOrThrow } from "@/lib/guard";
import { RECEIPT_KEYS, RECEIPT_LIMITS } from "@/lib/receipt-config";

const KEYS = ["allow_negative_stock", "allow_discount", "tabs_enabled"];

export async function setSettingAction(key: string, value: boolean): Promise<ActionResult> {
  try {
    const user = await permOrThrow("configuracoes");
    if (!KEYS.includes(key)) return { ok: false, error: "Configuração inválida." };
    await db
      .insert(schema.settings)
      .values({ key, value: String(value) })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: String(value), updatedAt: new Date() } });
    await audit(user.id, "SETTING_CHANGE", "setting", key, { value });
    revalidatePath("/configuracoes");
    revalidatePath("/pdv");
    revalidatePath("/comandas");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const L = RECEIPT_LIMITS;
const receiptSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do estabelecimento.").max(L.name, `Nome: máximo ${L.name} caracteres.`),
  doc: z.string().trim().max(L.doc, `CNPJ/CPF: máximo ${L.doc} caracteres.`),
  address: z.string().trim().max(L.address, `Endereço: máximo ${L.address} caracteres.`),
  phone: z.string().trim().max(L.phone, `Telefone: máximo ${L.phone} caracteres.`),
  footer: z.string().trim().max(L.footer, `Rodapé: máximo ${L.footer} caracteres.`),
  width: z.enum(["58", "80"]),
  autoPrint: z.boolean(),
  showOperator: z.boolean(),
});

export async function saveReceiptSettingsAction(input: unknown): Promise<ActionResult> {
  try {
    const user = await permOrThrow("configuracoes");
    const parsed = receiptSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const d = parsed.data;
    const rows = [
      [RECEIPT_KEYS.name, d.name], [RECEIPT_KEYS.doc, d.doc], [RECEIPT_KEYS.address, d.address],
      [RECEIPT_KEYS.phone, d.phone], [RECEIPT_KEYS.footer, d.footer], [RECEIPT_KEYS.width, d.width],
      [RECEIPT_KEYS.autoPrint, String(d.autoPrint)], [RECEIPT_KEYS.showOperator, String(d.showOperator)],
    ].map(([key, value]) => ({ key, value }));
    await db.transaction(async (tx) => {
      for (const r of rows) {
        await tx.insert(schema.settings).values(r).onConflictDoUpdate({ target: schema.settings.key, set: { value: r.value, updatedAt: new Date() } });
      }
      await audit(user.id, "SETTING_CHANGE", "setting", "receipt", { width: d.width, autoPrint: d.autoPrint }, tx);
    });
    revalidatePath("/configuracoes");
    revalidatePath("/pdv");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveServiceFeeAction(percent: number): Promise<ActionResult> {
  try {
    const user = await permOrThrow("configuracoes");
    if (!Number.isFinite(percent) || percent < 0 || percent > 30) return { ok: false, error: "A taxa de serviço deve ficar entre 0% e 30%." };
    const value = String(Math.round(percent * 10) / 10);
    await db.insert(schema.settings).values({ key: "service_fee_percent", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
    await audit(user.id, "SETTING_CHANGE", "setting", "service_fee_percent", { value });
    revalidatePath("/configuracoes");
    revalidatePath("/comandas");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
