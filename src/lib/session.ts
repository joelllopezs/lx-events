// Seguro para o Edge (middleware): usa apenas "jose"
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./permissions";

export const SESSION_COOKIE = "pdv_session";
export const SESSION_HOURS = 12;

/** Usuário "fresco", carregado do banco a cada requisição (ver lib/auth.ts). */
export type SessionUser = {
  id: string;
  name: string;
  username: string;
  role: Role;
  permissions: string[];
  /** Senha temporária: só pode trocar a senha até concluir (todas as outras permissões ficam bloqueadas). */
  mustChangePassword: boolean;
};

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("SESSION_SECRET ausente ou muito curta.");
  return new TextEncoder().encode(secret);
}

// O token guarda só o id: papel e permissões vêm do banco, então mudanças valem na hora.
export async function signSession(userId: string, issuedAt?: number) {
  return new SignJWT({ id: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(issuedAt)
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

export async function verifySession(token?: string): Promise<{ id: string; iat: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return typeof payload.id === "string" ? { id: payload.id, iat: typeof payload.iat === "number" ? payload.iat : 0 } : null;
  } catch {
    return null;
  }
}
