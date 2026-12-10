// Testa o ciclo completo: backup -> restaurar em banco novo -> conteúdo IDÊNTICO.
// Rode depois do test:stress (usa os dados que ele deixa no banco). Só funciona com Postgres local.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Pool } from "pg";
import { createBackup, restoreBackup, verifyBackup } from "../scripts/backup-lib";

const SRC = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(SRC)) { console.error("Recusado: DATABASE_URL precisa ser um Postgres LOCAL."); process.exit(3); }

const results: boolean[] = [];
const check = (name: string, ok: boolean, note = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${note ? "  — " + note : ""}`); };

function withDb(url: string, db: string) { const u = new URL(url); u.pathname = "/" + db; return u.toString(); }

async function fingerprint(url: string) {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { rows: ts } = await pool.query<{ t: string }>(`select table_name t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`);
    const out: Record<string, string> = {};
    for (const { t } of ts) {
      const { rows } = await pool.query<{ n: number; h: string }>(`select count(*)::int n, coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text)), '') h from "${t}" x`);
      out[t] = `${rows[0].n}:${rows[0].h}`;
    }
    return out;
  } finally { await pool.end(); }
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pdv-backup-"));
  const admin = new Pool({ connectionString: withDb(SRC, "postgres"), max: 1 });
  const target = "pdv_restore_test";
  const TARGET = withDb(SRC, target);
  try {
    const srcPool = new Pool({ connectionString: SRC, max: 1 });
    const { rows: [u] } = await srcPool.query<{ n: number }>("select count(*)::int n from sales");
    await srcPool.end();
    check("pré-condição: o banco de origem tem vendas (rode test:stress antes)", u.n > 0, `vendas=${u.n}`);

    const { dir, manifest } = await createBackup(SRC, tmp);
    const total = manifest.tabelas.reduce((s, t) => s + t.rows, 0);
    check("backup cria uma pasta com manifest e um arquivo por tabela", fs.existsSync(path.join(dir, "manifest.json")) && manifest.tabelas.every((t) => fs.existsSync(path.join(dir, t.file))), `${manifest.tabelas.length} tabelas, ${total} registros`);
    check("verificação de integridade passa no backup novo", (() => { try { verifyBackup(dir); return true; } catch { return false; } })());

    // banco de destino novo, migrado e vazio
    await admin.query(`drop database if exists ${target}`);
    await admin.query(`create database ${target}`);
    const dest = new Pool({ connectionString: TARGET, max: 1 });
    const mig = fs.readdirSync(path.resolve("drizzle")).filter((f) => f.endsWith(".sql")).sort();
    for (const f of mig) await dest.query(fs.readFileSync(path.resolve("drizzle", f), "utf8").replace(/--> statement-breakpoint/g, ""));
    await dest.end();

    // arquivo adulterado é detectado ANTES de tocar no banco
    const bad = path.join(tmp, "adulterado");
    fs.cpSync(dir, bad, { recursive: true });
    const victim = manifest.tabelas.find((t) => t.rows > 0)!;
    fs.appendFileSync(path.join(bad, victim.file), " ");
    let tamper = "";
    try { await restoreBackup(TARGET, bad); } catch (e) { tamper = (e as Error).message; }
    check("arquivo alterado é recusado (checksum) e o banco continua vazio", /corrompido|alterado|Contagem/.test(tamper), tamper.slice(0, 70));

    const done = await restoreBackup(TARGET, dir);
    check("restauração conclui com todas as tabelas", done.tabelas.length === manifest.tabelas.length);

    const a = await fingerprint(SRC), b = await fingerprint(TARGET);
    const diff = Object.keys(a).filter((t) => a[t] !== b[t]);
    check("restaurado é IDÊNTICO ao original (contagem + hash do conteúdo de cada tabela)", diff.length === 0, diff.length ? `diferem: ${diff.join(", ")}` : `${Object.keys(a).length} tabelas conferidas`);

    const dst = new Pool({ connectionString: TARGET, max: 1 });
    const { rows: [seq] } = await dst.query<{ next: number; max: number }>(`select nextval(pg_get_serial_sequence('sales','sale_number'))::int next, (select max(sale_number) from sales)::int max`);
    check("contador do número da venda continua do maior (sem repetir número)", seq.next > seq.max, `próximo=${seq.next}, maior=${seq.max}`);
    await dst.end();

    let again = "";
    try { await restoreBackup(TARGET, dir); } catch (e) { again = (e as Error).message; }
    check("restaurar em banco que já tem dados é recusado", /NÃO está vazio/.test(again), again.slice(0, 60));
    const c = await fingerprint(TARGET);
    check("a tentativa recusada não alterou nada", Object.keys(b).every((t) => b[t] === c[t]));

    // banco sem migrar
    await admin.query(`drop database if exists ${target}_vazio`);
    await admin.query(`create database ${target}_vazio`);
    let nomig = "";
    try { await restoreBackup(withDb(SRC, target + "_vazio"), dir); } catch (e) { nomig = (e as Error).message; }
    check("banco sem migrações é recusado com instrução clara", /db:migrate/.test(nomig), nomig.slice(0, 70));
    await admin.query(`drop database if exists ${target}_vazio`);
  } finally {
    await admin.query(`drop database if exists ${target}`).catch(() => {});
    await admin.end();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passaram`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
