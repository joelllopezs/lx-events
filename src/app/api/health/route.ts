import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Verificação de saúde para monitores externos (UptimeRobot, BetterStack...).
 * Sem login e sem dados sensíveis: só diz se o app e o banco respondem.
 */
async function check() {
  const started = Date.now();
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000)),
    ]);
    return Response.json({ status: "ok", db: "ok", ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "error", db: "error", ms: Date.now() - started }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = check;
export const HEAD = check;
