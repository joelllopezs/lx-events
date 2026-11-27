// Seguro para o Edge (middleware): usa apenas "jose"
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "pdv_session";
export const SESSION_HOURS = 12;

export type SessionUser = {
  id: string;
  name: string;
  username: string;
  role: "ADMIN" | "OPERATOR";
  canGiveBonus: boolean;
};

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("SESSION_SECRET ausente ou muito curta.");
  return new TextEncoder().encode(secret);
}

export async function signSession(user: SessionUser) {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

export async function verifySession(token?: string): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}
