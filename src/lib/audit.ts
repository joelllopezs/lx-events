import "server-only";
import { db, schema } from "@/db";
import type { Tx } from "./stock";

/**
 * Grava o log de auditoria.
 * - Dentro de uma transação, passe `tx`: usa a MESMA conexão (abrir outra conexão com a transação
 *   segurando a primeira esgota o pool sob carga e trava o sistema) e, se falhar, desfaz a operação.
 * - Fora de transação, uma falha de log nunca derruba a ação do usuário.
 */
export async function audit(
  userId: string | null,
  action: string,
  entity?: string,
  entityId?: string,
  details?: unknown,
  tx?: Tx,
) {
  const row = { userId, action, entity, entityId, details: details ?? null };
  if (tx) {
    await tx.insert(schema.auditLogs).values(row);
    return;
  }
  try {
    await db.insert(schema.auditLogs).values(row);
  } catch (e) {
    console.error("Falha ao gravar log de auditoria", e);
  }
}
