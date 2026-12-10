// Limite de tentativas de login/troca de senha, baseado nos registros de auditoria (sem tabela extra).
// Sem "server-only": também usado por scripts/reset-admin.ts.
import { sql } from "drizzle-orm";
import type { db as Db } from "@/db";
import { schema } from "@/db";

type Executor = Pick<typeof Db, "execute" | "insert">;

export const WINDOW_MIN = 15;
export const MAX_PER_PAIR = 6; // mesmo usuário + mesmo IP
export const MAX_PER_IP = 20;
export const MAX_PER_USER = 40; // qualquer IP (tentativa distribuída)

const WINDOW = sql.raw(`interval '${WINDOW_MIN} minutes'`);

/** Contagens de falhas recentes, já descontando desbloqueios feitos por um administrador. */
export async function isThrottled(ex: Executor, username: string, ip: string): Promise<boolean> {
  const r = await ex.execute<{ pair: number; ip: number; usr: number }>(sql`
    with su as (select max(created_at) t from audit_logs where action = 'LOGIN_UNLOCK' and entity_id = ${username}),
         si as (select max(created_at) t from audit_logs where action = 'LOGIN_UNLOCK' and details->'ips' @> to_jsonb(${ip}::text))
    select
      count(*) filter (where f.entity_id = ${username} and f.details->>'ip' = ${ip}
        and f.created_at > coalesce(greatest((select t from su), (select t from si)), '-infinity'))::int as pair,
      count(*) filter (where f.details->>'ip' = ${ip}
        and f.created_at > coalesce((select t from si), '-infinity'))::int as ip,
      count(*) filter (where f.entity_id = ${username}
        and f.created_at > coalesce((select t from su), '-infinity'))::int as usr
    from audit_logs f
    where f.action = 'LOGIN_FAILED' and f.created_at > now() - ${WINDOW}`);
  const row = r.rows[0];
  return row.pair >= MAX_PER_PAIR || row.ip >= MAX_PER_IP || row.usr >= MAX_PER_USER;
}

export async function recordLoginFailure(ex: Executor, username: string, ip: string) {
  await ex.insert(schema.auditLogs).values({ userId: null, action: "LOGIN_FAILED", entity: "login", entityId: username, details: { ip } });
}

/** Libera o usuário (e os IPs de onde vieram as falhas) sem apagar o histórico de auditoria. */
export async function unlockUser(ex: Executor, username: string, byUserId: string | null) {
  const r = await ex.execute<{ ip: string | null }>(sql`
    select distinct details->>'ip' as ip from audit_logs
    where action = 'LOGIN_FAILED' and entity_id = ${username} and created_at > now() - ${WINDOW}`);
  const ips = r.rows.map((x) => x.ip).filter((x): x is string => !!x);
  await ex.insert(schema.auditLogs).values({ userId: byUserId, action: "LOGIN_UNLOCK", entity: "login", entityId: username, details: { ips, by: byUserId ?? "linha-de-comando" } });
  return { ips };
}

/** Situação de bloqueio de vários usuários de uma vez (tela de Usuários). */
export async function lockoutStatus(ex: Executor, usernames: string[]) {
  const out = new Map<string, { failures: number; blocked: boolean }>();
  if (usernames.length === 0) return out;
  const r = await ex.execute<{ u: string; ip: string | null; n: number }>(sql`
    select f.entity_id as u, f.details->>'ip' as ip, count(*)::int as n
    from audit_logs f
    where f.action = 'LOGIN_FAILED' and f.created_at > now() - ${WINDOW}
      and f.entity_id in (${sql.join(usernames.map((n) => sql`${n}`), sql`, `)})
      and f.created_at > coalesce((select max(created_at) from audit_logs where action = 'LOGIN_UNLOCK' and entity_id = f.entity_id), '-infinity')
    group by 1, 2`);
  for (const row of r.rows) {
    const cur = out.get(row.u) ?? { failures: 0, blocked: false };
    cur.failures += row.n;
    if (row.n >= MAX_PER_PAIR) cur.blocked = true;
    out.set(row.u, cur);
  }
  for (const v of out.values()) if (v.failures >= MAX_PER_USER) v.blocked = true;
  return out;
}

/** Falhas de "senha atual" ao trocar a senha (evita adivinhar a senha com uma sessão roubada). */
export async function passwordChangeThrottled(ex: Executor, userId: string): Promise<boolean> {
  const r = await ex.execute<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = 'PASSWORD_FAILED' and entity_id = ${userId} and created_at > now() - ${WINDOW}`);
  return r.rows[0].n >= MAX_PER_PAIR;
}
