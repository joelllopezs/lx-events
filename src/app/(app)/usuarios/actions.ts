"use server";

import bcrypt from "bcryptjs";
import { and, eq, ne, count } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { fail, AppError, type ActionResult } from "@/lib/errors";
import { adminOrThrow } from "@/lib/guard";
import { isPermission } from "@/lib/permissions";
import { unlockUser } from "@/lib/login-throttle";
import { applyTempPassword } from "@/lib/admin-recovery";

const userSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,60}$/, "Usuário: 3 a 60 caracteres (letras, números, ponto, hífen ou _)."),
  password: z.string().max(200, "Senha muito longa.").optional(),
  role: z.enum(["ADMIN", "MANAGER", "OPERATOR"]),
  // null = segue o padrão do perfil
  permissions: z.array(z.string()).nullable(),
  active: z.boolean(),
});

async function otherActiveAdmins(excludeId?: string) {
  const [r] = await db
    .select({ n: count() })
    .from(schema.users)
    .where(and(eq(schema.users.role, "ADMIN"), eq(schema.users.active, true), excludeId ? ne(schema.users.id, excludeId) : undefined));
  return r.n;
}

export async function saveUserAction(input: unknown): Promise<ActionResult> {
  try {
    const me = await adminOrThrow();
    const parsed = userSchema.safeParse(input);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message);
    const d = parsed.data;
    const permissions = d.role === "ADMIN" || d.permissions === null ? null : d.permissions.filter(isPermission);
    const password = d.password?.trim() ?? "";

    if (!d.id) {
      if (password.length < 8) throw new AppError("A senha precisa ter pelo menos 8 caracteres.");
      const [u] = await db
        .insert(schema.users)
        .values({
          name: d.name, username: d.username, role: d.role, permissions,
          canGiveBonus: false, active: d.active, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true,
        })
        .returning({ id: schema.users.id });
      await audit(me.id, "USER_CREATE", "user", u.id, { username: d.username, role: d.role });
    } else {
      if (password && password.length < 8) throw new AppError("A senha precisa ter pelo menos 8 caracteres.");
      const [current] = await db.select().from(schema.users).where(eq(schema.users.id, d.id));
      if (!current) throw new AppError("Usuário não encontrado.");
      // Nunca deixar o sistema sem administrador ativo (nem trancar a si mesmo para fora)
      const losesAdmin = current.role === "ADMIN" && (d.role !== "ADMIN" || !d.active);
      if (losesAdmin && (await otherActiveAdmins(d.id)) === 0) throw new AppError("Precisa existir pelo menos um administrador ativo.");
      if (d.id === me.id && !d.active) throw new AppError("Você não pode desativar o próprio usuário.");

      await db
        .update(schema.users)
        .set({
          name: d.name, username: d.username, role: d.role, permissions, active: d.active,
          // a coluna antiga deixa de ser usada quando há perfil/lista definidos aqui
          canGiveBonus: false,
          // senha definida por administrador = temporária: troca obrigatória e derruba sessões antigas
          ...(password ? { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true, passwordChangedAt: new Date() } : {}),
        })
        .where(eq(schema.users.id, d.id));
      await audit(me.id, "USER_UPDATE", "user", d.id, { role: d.role, active: d.active, passwordChanged: !!password });
    }
    revalidatePath("/usuarios");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Gera uma senha temporária (mostrada UMA vez ao administrador). O usuário é obrigado a trocá-la ao entrar. */
export async function resetPasswordAction(userId: string): Promise<ActionResult<{ password: string; username: string }>> {
  try {
    const me = await adminOrThrow();
    const id = z.string().uuid().safeParse(userId);
    if (!id.success) throw new AppError("Usuário inválido.");
    if (id.data === me.id) throw new AppError('Para trocar a sua própria senha use "Alterar senha" no menu.');
    const [target] = await db.select().from(schema.users).where(eq(schema.users.id, id.data));
    if (!target) throw new AppError("Usuário não encontrado.");
    const password = await db.transaction(async (tx) => {
      const pw = await applyTempPassword(tx, target, me.id);
      // A senha NUNCA vai para a auditoria
      await audit(me.id, "USER_PASSWORD_RESET", "user", target.id, { username: target.username }, tx);
      return pw;
    });
    revalidatePath("/usuarios");
    return { ok: true, data: { password, username: target.username } };
  } catch (e) {
    return fail(e);
  }
}

/** Libera quem foi bloqueado por muitas tentativas de login (sem apagar o histórico). */
export async function unlockUserAction(userId: string): Promise<ActionResult> {
  try {
    const me = await adminOrThrow();
    const id = z.string().uuid().safeParse(userId);
    if (!id.success) throw new AppError("Usuário inválido.");
    const [target] = await db.select().from(schema.users).where(eq(schema.users.id, id.data));
    if (!target) throw new AppError("Usuário não encontrado.");
    await unlockUser(db, target.username, me.id);
    revalidatePath("/usuarios");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
