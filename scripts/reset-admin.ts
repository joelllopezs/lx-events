// Emergência: o administrador esqueceu a senha ou foi bloqueado e não há outro admin para ajudar.
// Quem tem acesso ao banco (DATABASE_URL) tem permissão para isto.
//   npm run admin:reset                      -> usuário de ADMIN_USERNAME (ou "admin")
//   npm run admin:reset -- --usuario=maria   -> outro usuário
import "./env";
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { applyTempPassword } from "../src/lib/admin-recovery";

async function main() {
  const arg = process.argv.find((a) => a.startsWith("--usuario="))?.slice(10);
  const username = (arg || process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
  if (!user) {
    const admins = await db.select({ u: schema.users.username }).from(schema.users).where(eq(schema.users.role, "ADMIN"));
    throw new Error(`Usuário "${username}" não encontrado. Administradores existentes: ${admins.map((a) => a.u).join(", ") || "(nenhum)"}. Use --usuario=NOME.`);
  }
  const password = await db.transaction(async (tx) => {
    const pw = await applyTempPassword(tx, user, null);
    // Administrador desativado volta a ficar ativo (senão a recuperação não adiantaria)
    if (user.role === "ADMIN" && !user.active) await tx.update(schema.users).set({ active: true }).where(eq(schema.users.id, user.id));
    await tx.insert(schema.auditLogs).values({ userId: null, action: "PASSWORD_RESET_CLI", entity: "user", entityId: user.id, details: { username, reactivated: user.role === "ADMIN" && !user.active } });
    return pw;
  });
  console.log(`\nSenha temporária de "${username}":  ${password}`);
  console.log("A pessoa será obrigada a trocá-la no primeiro acesso. Bloqueios de login e sessões antigas foram limpos.");
  console.log("Anote agora: esta senha não será mostrada de novo.");
  process.exit(0);
}
main().catch((e) => { console.error("\nFalha:", e.message ?? e); process.exit(1); });
