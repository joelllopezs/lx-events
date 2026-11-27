import "server-only";
import { getSession } from "./auth";
import { AppError } from "./errors";

export async function adminOrThrow() {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  if (u.role !== "ADMIN") throw new AppError("Apenas administradores podem fazer isso.");
  return u;
}
