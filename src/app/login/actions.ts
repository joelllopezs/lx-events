"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { createSession, destroySession } from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Informe o usuário."),
  password: z.string().min(1, "Informe a senha."),
});

export type LoginState = { error?: string };

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const username = parsed.data.username.toLowerCase();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));

  // Mesma mensagem para usuário inexistente, inativo ou senha errada
  const valid = user && user.active && (await bcrypt.compare(parsed.data.password, user.passwordHash));
  if (!user || !valid) return { error: "Usuário ou senha incorretos." };

  await createSession({
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    canGiveBonus: user.canGiveBonus,
  });
  await audit(user.id, "LOGIN", "user", user.id);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
