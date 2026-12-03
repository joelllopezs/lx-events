"use server";

import bcrypt from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { createSession, destroySession } from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Informe o usuário."),
  password: z.string().min(1, "Informe a senha.").max(200, "Senha inválida."),
});

export type LoginState = { error?: string };

// Hash de mentira: quando o usuário não existe ainda gastamos o mesmo tempo de um bcrypt real,
// para ninguém descobrir quais usuários existem medindo a resposta.
const DUMMY_HASH = "$2a$10$JDHKRn75Aq5bdtHwkfpHO.7Ou3UpSiT0ZPCnbiSO3cufaloNB6nlS";

const WINDOW_MIN = 15;
const MAX_PER_PAIR = 6; // mesmo usuário + mesmo IP
const MAX_PER_IP = 20;
const MAX_PER_USER = 40; // qualquer IP (tentativa distribuída)

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "desconhecido").trim().slice(0, 64);
}

/** Conta falhas recentes gravadas na auditoria (sem tabela nova). */
async function isThrottled(username: string, ip: string) {
  const A = schema.auditLogs;
  const since = new Date(Date.now() - WINDOW_MIN * 60_000);
  const [r] = await db
    .select({
      pair: sql<number>`count(*) filter (where ${A.entityId} = ${username} and ${A.details}->>'ip' = ${ip})::int`,
      ip: sql<number>`count(*) filter (where ${A.details}->>'ip' = ${ip})::int`,
      user: sql<number>`count(*) filter (where ${A.entityId} = ${username})::int`,
    })
    .from(A)
    .where(and(eq(A.action, "LOGIN_FAILED"), gt(A.createdAt, since)));
  return r.pair >= MAX_PER_PAIR || r.ip >= MAX_PER_IP || r.user >= MAX_PER_USER;
}

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const username = parsed.data.username.toLowerCase().slice(0, 60);
  const ip = await clientIp();
  if (await isThrottled(username, ip)) {
    return { error: `Muitas tentativas. Aguarde ${WINDOW_MIN} minutos e tente novamente.` };
  }
  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));

  // Mesma mensagem para usuário inexistente, inativo ou senha errada
  const passOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active || !passOk) {
    await audit(null, "LOGIN_FAILED", "login", username, { ip });
    return { error: "Usuário ou senha incorretos." };
  }

  await createSession(user.id);
  await audit(user.id, "LOGIN", "user", user.id);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
