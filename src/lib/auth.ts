import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { can, effectivePermissions, type Permission } from "./permissions";
import { navFor } from "@/components/nav";
import { SESSION_COOKIE, SESSION_HOURS, signSession, verifySession, type SessionUser } from "./session";

// Uma consulta por requisição. Usuário removido/inativo perde o acesso imediatamente,
// e mudanças de perfil/permissões valem sem precisar sair e entrar de novo.
const loadUser = cache(async (id: string): Promise<SessionUser | null> => {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!u || !u.active) return null;
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    permissions: effectivePermissions(u.role, u.permissions, u.canGiveBonus),
  };
});

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = await verifySession(store.get(SESSION_COOKIE)?.value);
  return token ? loadUser(token.id) : null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  return user;
}

/** Protege uma tela: sem permissão, leva para a primeira tela que o usuário pode abrir. */
export async function requirePermission(perm: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (can(user, perm)) return user;
  const first = navFor(user)[0];
  redirect(first ? first.href : "/sem-acesso");
}

export async function createSession(userId: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, await signSession(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
