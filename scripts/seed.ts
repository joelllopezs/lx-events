import "./env";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";

async function main() {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("Defina ADMIN_PASSWORD no .env antes de rodar o seed.");
  if (password.length < 8) throw new Error("ADMIN_PASSWORD precisa ter pelo menos 8 caracteres.");

  const passwordHash = await bcrypt.hash(password, 10);
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.username, username));

  if (existing) {
    // Rodar o seed de novo NÃO troca mais a senha por engano; para redefinir use RESET_ADMIN_PASSWORD=true
    if (process.env.RESET_ADMIN_PASSWORD === "true") {
      await db.update(schema.users).set({ passwordHash, role: "ADMIN", active: true }).where(eq(schema.users.id, existing.id));
      console.log(`Administrador "${username}" atualizado (senha redefinida).`);
    } else {
      console.log(`Administrador "${username}" já existe: senha mantida. (Defina RESET_ADMIN_PASSWORD=true para redefinir.)`);
    }
  } else {
    await db.insert(schema.users).values({
      name: "Administrador",
      username,
      passwordHash,
      role: "ADMIN",
      canGiveBonus: true,
    });
    console.log(`Administrador "${username}" criado.`);
  }

  const defaults = ["Cafés", "Capuccinos", "Bebidas", "Alimentos", "Outros"];
  for (const name of defaults) {
    await db.insert(schema.categories).values({ name }).onConflictDoNothing();
  }
  await db
    .insert(schema.settings)
    .values([
      { key: "allow_negative_stock", value: "false" },
      { key: "allow_discount", value: "false" },
    ])
    .onConflictDoNothing();
  console.log("Categorias e configurações padrão garantidas.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});