import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizeParams, pageNum } from "@/lib/params";
import { requirePermission } from "@/lib/auth";
import { MOVEMENT_LABELS as LABELS } from "@/lib/labels";
import { movementsWhere, parseMovementType } from "@/lib/report-filters";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 30;

export default async function MovimentacoesPage({ searchParams }: { searchParams: Promise<{ q?: string; tipo?: string; page?: string }> }) {
  await requirePermission("movimentacoes");
  const { q, tipo, page: pg } = normalizeParams(await searchParams);
  const page = pageNum(pg);
  const validTipo = parseMovementType(tipo);
  const where = movementsWhere({ q, tipo });

  const [{ total }] = await db
    .select({ total: count() })
    .from(schema.stockMovements)
    .innerJoin(schema.products, eq(schema.stockMovements.productId, schema.products.id))
    .where(where);

  const rows = await db
    .select({ m: schema.stockMovements, product: schema.products.name, user: schema.users.name })
    .from(schema.stockMovements)
    .innerJoin(schema.products, eq(schema.stockMovements.productId, schema.products.id))
    .leftJoin(schema.users, eq(schema.stockMovements.createdBy, schema.users.id))
    .where(where)
    .orderBy(desc(schema.stockMovements.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Movimentações de estoque</h1>
        <ExportMenu items={[{ tipo: "movimentacoes", label: "Movimentações" }]} params={{ q, tipo: validTipo }} />
      </div>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar produto" className="input max-w-xs" />
        <select name="tipo" defaultValue={validTipo ?? ""} className="input max-w-xs">
          <option value="">Todos os tipos</option>
          {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      <ul className="space-y-3 md:hidden">
        {rows.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhuma movimentação registrada.</li>}
        {rows.map(({ m, product, user }) => {
          const q = Number(m.quantity);
          return (
            <li key={m.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{product}</p>
                  <p className="text-xs text-stone-500">{LABELS[m.movementType]}</p>
                </div>
                <p className={`shrink-0 text-lg font-semibold tabular-nums ${q < 0 ? "text-red-700" : "text-green-700"}`}>{q > 0 ? `+${q}` : q}</p>
              </div>
              <p className="mt-1 text-sm tabular-nums text-stone-600">Saldo: {Number(m.previousBalance)} → {Number(m.newBalance)}</p>
              <p className="mt-1 text-xs text-stone-500">{m.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {user ?? "—"}</p>
              {m.notes && <p className="mt-1 text-xs text-stone-500">Obs.: {m.notes}</p>}
            </li>
          );
        })}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Data</th>
              <th className="px-4 py-3 font-medium">Produto</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 text-right font-medium">Qtd.</th>
              <th className="px-4 py-3 text-right font-medium">Antes</th>
              <th className="px-4 py-3 text-right font-medium">Depois</th>
              <th className="px-4 py-3 font-medium">Responsável</th>
              <th className="px-4 py-3 font-medium">Observação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-stone-500">Nenhuma movimentação registrada.</td></tr>}
            {rows.map(({ m, product, user }) => {
              const q = Number(m.quantity);
              return (
                <tr key={m.id}>
                  <td className="whitespace-nowrap px-4 py-3">{m.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                  <td className="px-4 py-3">{product}</td>
                  <td className="px-4 py-3">{LABELS[m.movementType]}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${q < 0 ? "text-red-700" : "text-green-700"}`}>{q > 0 ? `+${q}` : q}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(m.previousBalance)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(m.newBalance)}</td>
                  <td className="px-4 py-3">{user ?? "—"}</td>
                  <td className="px-4 py-3 text-stone-500">{m.notes ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} params={{ q, tipo: validTipo }} />
    </div>
  );
}
