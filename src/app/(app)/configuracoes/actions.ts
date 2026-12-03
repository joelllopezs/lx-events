"use server";

import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { fail, type ActionResult } from "@/lib/errors";
import { permOrThrow } from "@/lib/guard";

const KEYS = ["allow_negative_stock", "allow_discount"];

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
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
