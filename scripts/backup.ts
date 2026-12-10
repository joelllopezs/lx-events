import "./env";
import path from "node:path";
import { createBackup } from "./backup-lib";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida (.env.local).");
  const dirArg = process.argv.find((a) => a.startsWith("--pasta="))?.slice(8);
  const base = path.resolve(dirArg ?? "backups");
  const { dir, manifest } = await createBackup(url, base);
  const total = manifest.tabelas.reduce((s, t) => s + t.rows, 0);
  console.log(`\nBackup concluído: ${dir}`);
  for (const t of manifest.tabelas) console.log(`  ${t.name.padEnd(18)} ${String(t.rows).padStart(7)} registros`);
  console.log(`  ${"TOTAL".padEnd(18)} ${String(total).padStart(7)}`);
  console.log("\nATENÇÃO: o backup contém dados de vendas e as senhas (criptografadas) dos usuários.");
  console.log("Guarde em local seguro e NUNCA envie para o git (a pasta backups/ já está ignorada).");
}
main().catch((e) => { console.error("\nFalha no backup:", e.message ?? e); process.exit(1); });
