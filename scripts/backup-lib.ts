// Backup e restauração SEM pg_dump: usa só o driver "pg" (funciona no Windows sem instalar nada).
// Formato: uma pasta com um arquivo .ndjson por tabela (uma linha JSON por registro) + manifest.json
// com contagem e SHA-256 de cada arquivo.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";

export type ManifestTable = { name: string; rows: number; file: string; sha256: string };
export type Manifest = { formato: 1; criadoEm: string; banco: string; tabelas: ManifestTable[] };

const q = (id: string) => `"${id.replace(/"/g, '""')}"`;
const sha = (buf: Buffer | string) => createHash("sha256").update(buf).digest("hex");

/** Tabelas do schema public em ordem de dependência (pais antes dos filhos), via chaves estrangeiras. */
async function tablesInOrder(c: PoolClient): Promise<string[]> {
  const { rows: t } = await c.query<{ name: string }>(
    `select table_name as name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`,
  );
  const names = t.map((r) => r.name);
  const { rows: fk } = await c.query<{ child: string; parent: string }>(`
    select cl.relname as child, pl.relname as parent
    from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_class pl on pl.oid = k.confrelid
    join pg_namespace n on n.oid = cl.relnamespace
    where k.contype = 'f' and n.nspname = 'public' and cl.relname <> pl.relname`);
  const deps = new Map(names.map((n) => [n, new Set<string>()]));
  for (const { child, parent } of fk) deps.get(child)?.add(parent);
  const out: string[] = [];
  const left = new Set(names);
  while (left.size) {
    const ready = [...left].filter((n) => [...(deps.get(n) ?? [])].every((d) => !left.has(d))).sort();
    if (ready.length === 0) throw new Error(`Dependência circular entre tabelas: ${[...left].join(", ")}`);
    for (const n of ready) { out.push(n); left.delete(n); }
  }
  return out;
}

function dbLabel(url: string) {
  try { const u = new URL(url); return `${u.hostname}${u.pathname}`; } catch { return "banco"; }
}

export async function createBackup(connectionString: string, baseDir: string, now = new Date()): Promise<{ dir: string; manifest: Manifest }> {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const dir = path.join(baseDir, stamp);
  fs.mkdirSync(dir, { recursive: true });

  const pool = new Pool({ connectionString, max: 1 });
  const c = await pool.connect();
  try {
    // Uma "foto" única do banco: todas as tabelas refletem o MESMO instante, mesmo com o sistema em uso
    await c.query("begin isolation level repeatable read read only");
    const tables = await tablesInOrder(c);
    const out: ManifestTable[] = [];
    for (const name of tables) {
      const { rows } = await c.query<{ r: unknown }>(`select to_jsonb(t) as r from ${q(name)} t`);
      const body = rows.map((x) => JSON.stringify(x.r)).join("\n") + (rows.length ? "\n" : "");
      const file = `${name}.ndjson`;
      fs.writeFileSync(path.join(dir, file), body, "utf8");
      out.push({ name, rows: rows.length, file, sha256: sha(body) });
    }
    await c.query("commit");
    const manifest: Manifest = { formato: 1, criadoEm: now.toISOString(), banco: dbLabel(connectionString), tabelas: out };
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
    return { dir, manifest };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

/** Confere se a pasta está íntegra (arquivos presentes e SHA-256 iguais) sem tocar em nenhum banco. */
export function verifyBackup(dir: string): Manifest {
  const mf = path.join(dir, "manifest.json");
  if (!fs.existsSync(mf)) throw new Error(`manifest.json não encontrado em ${dir}.`);
  const manifest = JSON.parse(fs.readFileSync(mf, "utf8")) as Manifest;
  if (manifest.formato !== 1) throw new Error("Formato de backup desconhecido.");
  for (const t of manifest.tabelas) {
    const f = path.join(dir, t.file);
    if (!fs.existsSync(f)) throw new Error(`Arquivo ausente no backup: ${t.file}`);
    const body = fs.readFileSync(f, "utf8");
    if (sha(body) !== t.sha256) throw new Error(`Arquivo corrompido ou alterado: ${t.file}`);
    const lines = body ? body.trimEnd().split("\n").length : 0;
    if (lines !== t.rows) throw new Error(`Contagem diferente em ${t.file}: esperado ${t.rows}, encontrado ${lines}.`);
  }
  return manifest;
}

/**
 * Restaura num banco JÁ MIGRADO e VAZIO (tudo ou nada: se algo falhar, nada é gravado).
 * Recusa se o banco tiver qualquer dado, para nunca misturar nem sobrescrever.
 */
export async function restoreBackup(connectionString: string, dir: string): Promise<Manifest> {
  const manifest = verifyBackup(dir);
  const pool = new Pool({ connectionString, max: 1 });
  const c = await pool.connect();
  try {
    const existing = await tablesInOrder(c);
    const missing = manifest.tabelas.filter((t) => !existing.includes(t.name)).map((t) => t.name);
    if (missing.length) throw new Error(`O banco de destino não tem as tabelas: ${missing.join(", ")}. Rode "npm run db:migrate" nele primeiro.`);
    for (const name of existing) {
      const { rows } = await c.query<{ n: number }>(`select count(*)::int n from ${q(name)}`);
      if (rows[0].n > 0) throw new Error(`O banco de destino NÃO está vazio (tabela "${name}" tem ${rows[0].n} registros). Restaure em um banco novo e vazio.`);
    }

    await c.query("begin");
    for (const t of manifest.tabelas) {
      const lines = fs.readFileSync(path.join(dir, t.file), "utf8").split("\n").filter(Boolean);
      for (let i = 0; i < lines.length; i += 500) {
        const chunk = "[" + lines.slice(i, i + 500).join(",") + "]";
        // jsonb_populate_recordset converte cada campo para o tipo certo da coluna (numeric, timestamptz, enum, jsonb...)
        await c.query(`insert into ${q(t.name)} overriding system value select * from jsonb_populate_recordset(null::${q(t.name)}, $1::jsonb)`, [chunk]);
      }
    }
    // Contadores automáticos (número da venda etc.) continuam do maior valor existente
    const { rows: seqs } = await c.query<{ tbl: string; col: string }>(`
      select table_name as tbl, column_name as col from information_schema.columns
      where table_schema='public' and (is_identity = 'YES' or column_default like 'nextval%')`);
    for (const { tbl, col } of seqs) {
      await c.query(`select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${q(col)}) from ${q(tbl)}), 0) + 1, false)`, [`public.${q(tbl)}`, col]);
    }
    for (const t of manifest.tabelas) {
      const { rows } = await c.query<{ n: number }>(`select count(*)::int n from ${q(t.name)}`);
      if (rows[0].n !== t.rows) throw new Error(`Contagem diferente após restaurar "${t.name}": esperado ${t.rows}, obtido ${rows[0].n}.`);
    }
    await c.query("commit");
    return manifest;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
