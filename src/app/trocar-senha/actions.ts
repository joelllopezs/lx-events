"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { createSession, getSession } from "@/lib/auth";
import { passwordChangeThrottled, WINDOW_MIN } from "@/lib/login-throttle";
import { validateNewPassword } from "@/lib/password";

export type ChangePasswordState = { error?: string };

const schemaIn = z.object({
  current: z.string().min(1, "Informe a senha atual.").max(200),
  next: z.string().max(200, "A senha é muito longa (máx. 200 caracteres)."),
  confirm: z.string().max(200),
});

export async function changePasswordAction(_: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const session = await getSession();
  if (!session) redirect("/login");

  const parsed = schemaIn.safeParse({ current: formData.get("current"), next: formData.get("next"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { current, next, confirm } = parsed.data;

  if (await passwordChangeThrottled(db, session.id)) {
    return { error: `Muitas tentativas com a senha atual errada. Aguarde ${WINDOW_MIN} minutos.` };
  }
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, session.id));
  if (!u || !u.active) redirect("/login");

  if (!(await bcrypt.compare(current, u.passwordHash))) {
    await audit(u.id, "PASSWORD_FAILED", "user", u.id);
    return { error: "A senha atual está incorreta." };
  }
  const problem = validateNewPassword(next, { username: u.username, current });
  if (problem) return { error: problem };
  if (next !== confirm) return { error: "A confirmação não é igual à nova senha." };

  await db.transaction(async (tx) => {
    await tx
      .update(schema.users)
      .set({ passwordHash: await bcrypt.hash(next, 10), mustChangePassword: false, passwordChangedAt: new Date() })
      .where(eq(schema.users.id, u.id));
    await audit(u.id, "PASSWORD_CHANGE", "user", u.id, { forced: u.mustChangePassword }, tx);
  });
  // As sessões antigas deixam de valer; esta pessoa recebe uma nova para continuar logada
  await createSession(u.id);
  redirect("/");
}
