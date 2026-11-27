import "server-only";
import { db, schema } from "@/db";

export async function audit(
  userId: string | null,
  action: string,
  entity?: string,
  entityId?: string,
  details?: unknown,
) {
  try {
    await db.insert(schema.auditLogs).values({ userId, action, entity, entityId, details: details ?? null });
  } catch (e) {
    console.error("Falha ao gravar log de auditoria", e);
  }
}
