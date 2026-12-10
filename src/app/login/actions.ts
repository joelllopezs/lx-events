"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { createSession, destroySession } from "@/lib/auth";
import { isThrottled, recordLoginFailure, WINDOW_MIN } from "@/lib/login-throttle";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Informe o usuário."),
  password: z.string().min(1, "Informe a senha.").max(200, "Senha inválida."),
});

export type LoginState = { error?: string };

// Hash de mentira: quando o usuário não existe ainda gastamos o mesmo tempo de um bcrypt real,
// para ninguém descobrir quais usuários existem medindo a resposta.
const DUMMY_HASH = "$2a$10$JDHKRn75Aq5bdtHwkfpHO.7Ou3UpSiT0ZPCnbiSO3cufaloNB6nlS";

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "desconhecido").trim().slice(0, 64);
}

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const username = parsed.data.username.toLowerCase().slice(0, 60);
  const ip = await clientIp();
  if (await isThrottled(db, username, ip)) {
    return { error: `Muitas tentativas. Aguarde ${WINDOW_MIN} minutos e tente novamente.` };
  }
  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));

  // Mesma mensagem para usuário inexistente, inativo ou senha errada
  const passOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active || !passOk) {
    await recordLoginFailure(db, username, ip);
    return { error: "Usuário ou senha incorretos." };
  }

  await createSession(user.id);
  await audit(user.id, "LOGIN", "user", user.id);
  redirect(user.mustChangePassword ? "/trocar-senha" : "/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
