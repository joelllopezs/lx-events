import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { toCsv, todayStamp } from "@/lib/export";
import { REPORTS } from "@/lib/reports";
import { toXlsx } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (msg: string, status: number) =>
  new NextResponse(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(req: NextRequest, { params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const def = Object.prototype.hasOwnProperty.call(REPORTS, tipo) ? REPORTS[tipo] : undefined;
  if (!def) return text("Relatório não encontrado.", 404);

  const user = await getSession();
  if (!user) return text("Sessão expirada. Entre novamente.", 401);
  const allowed = def.perm === "admin" ? user.role === "ADMIN" && !user.mustChangePassword : can(user, def.perm);
  if (!allowed) return text("Você não tem permissão para exportar este relatório.", 403);

  const sp = req.nextUrl.searchParams;
  const table = await def.build(user, (k) => sp.get(k)?.trim() || undefined);

  const csv = sp.get("formato") === "csv";
  const filename = `${tipo}_${todayStamp()}.${csv ? "csv" : "xlsx"}`;
  const body = csv ? toCsv(table) : new Uint8Array(toXlsx(table));

  await audit(user.id, "REPORT_EXPORT", "report", tipo, { formato: csv ? "csv" : "xlsx", linhas: table.rows.length });

  return new NextResponse(body as BodyInit, {
    headers: {
      "content-type": csv
        ? "text/csv; charset=utf-8"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
