import "server-only";
import { getSession } from "./auth";
import { AppError } from "./errors";
import { can, type Permission } from "./permissions";

export async function adminOrThrow() {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  if (u.mustChangePassword) throw new AppError("Troque sua senha para continuar.");
  if (u.role !== "ADMIN") throw new AppError("Apenas administradores podem fazer isso.");
  return u;
}

/** Para server actions: confere a permissão no servidor (esconder o botão não basta). */
export async function permOrThrow(perm: Permission) {
  const u = await getSession();
  if (!u) throw new AppError("Sessão expirada. Entre novamente.");
  if (u.mustChangePassword) throw new AppError("Troque sua senha para continuar.");
  if (!can(u, perm)) throw new AppError("Você não tem permissão para fazer isso.");
  return u;
}
