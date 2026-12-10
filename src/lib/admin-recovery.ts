// Sem "server-only": também é usado por scripts/reset-admin.ts (linha de comando).
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import type { db as Db } from "@/db";
import { schema } from "@/db";
import { unlockUser } from "./login-throttle";
import { generateTempPassword } from "./password";

type Executor = Pick<typeof Db, "execute" | "insert" | "update">;

/**
 * Troca a senha por uma temporária: exige troca no próximo acesso, derruba as sessões antigas
 * e desbloqueia o usuário. Quem chama grava a auditoria (a senha nunca é registrada).
 */
export async function applyTempPassword(ex: Executor, user: { id: string; username: string }, byUserId: string | null) {
  const password = generateTempPassword();
  const hash = await bcrypt.hash(password, 10);
  await ex.update(schema.users).set({ passwordHash: hash, mustChangePassword: true, passwordChangedAt: new Date() }).where(eq(schema.users.id, user.id));
  await unlockUser(ex, user.username, byUserId);
  return password;
}
