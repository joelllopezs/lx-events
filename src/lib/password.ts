// Sem "server-only" de propósito: também é usado pelos scripts de linha de comando (scripts/reset-admin.ts).
import { randomInt } from "node:crypto";

// Sem caracteres ambíguos (0/O, 1/l/I) para ditar a senha por telefone ou ler no papel sem erro
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Senha temporária legível, ex.: "Kd7m-Qx3P-wR9t" (12 caracteres aleatórios, ~68 bits). */
export function generateTempPassword(): string {
  const pick = () => ALPHABET[randomInt(ALPHABET.length)];
  const group = () => Array.from({ length: 4 }, pick).join("");
  return `${group()}-${group()}-${group()}`;
}

const WEAK = new Set([
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "senha123", "senha1234",
  "password", "password1", "qwertyui", "qwerty123", "abcd1234", "abc12345", "mudar123", "trocar123",
]);

/** Devolve a mensagem de erro, ou null se a senha nova é aceitável. */
export function validateNewPassword(pw: string, ctx: { username?: string; current?: string }): string | null {
  if (pw.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (pw.length > 200) return "A senha é muito longa (máx. 200 caracteres).";
  if (WEAK.has(pw.toLowerCase())) return "Essa senha é muito comum. Escolha outra.";
  if (/^(.)\1+$/.test(pw)) return "A senha não pode ser um único caractere repetido.";
  if (ctx.username && pw.toLowerCase().includes(ctx.username.toLowerCase())) return "A senha não pode conter o seu nome de usuário.";
  if (ctx.current !== undefined && pw === ctx.current) return "A nova senha precisa ser diferente da atual.";
  return null;
}
