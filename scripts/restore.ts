import "./env";
import path from "node:path";
import { restoreBackup, verifyBackup } from "./backup-lib";

async function main() {
  const dir = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!dir) throw new Error('Informe a pasta do backup. Ex.: npm run db:restore -- backups/2026-12-09_14-30-00 --confirmo');
  const full = path.resolve(dir);
  const m = verifyBackup(full); // só confere os arquivos; não mexe em banco
  console.log(`Backup íntegro: ${m.tabelas.length} tabelas, criado em ${m.criadoEm} (origem: ${m.banco}).`);
  if (process.argv.includes("--so-verificar")) return;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida (.env.local).");
  let destino = "banco";
  try { const u = new URL(url); destino = `${u.hostname}${u.pathname}`; } catch { /* ignora */ }
  console.log(`Destino da restauração: ${destino}`);
  if (!process.argv.includes("--confirmo")) {
    console.log('\nNada foi alterado. Para restaurar NESTE destino (precisa estar migrado e VAZIO), rode de novo com --confirmo.');
    process.exit(2);
  }
  const done = await restoreBackup(url, full);
  console.log(`\nRestauração concluída: ${done.tabelas.reduce((s, t) => s + t.rows, 0)} registros em ${done.tabelas.length} tabelas.`);
}
main().catch((e) => { console.error("\nFalha:", e.message ?? e); process.exit(1); });
