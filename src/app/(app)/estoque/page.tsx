import Link from "next/link";
import { and, count, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizeParams, pageNum } from "@/lib/params";
import { requirePermission } from "@/lib/auth";
import { stockWhere } from "@/lib/report-filters";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";
import { StockDialog } from "./stock-dialog";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

export default async function EstoquePage({ searchParams }: { searchParams: Promise<{ q?: string; low?: string; page?: string }> }) {
  await requirePermission("estoque");
  const { q, low, page: pg } = normalizeParams(await searchParams);
  const page = pageNum(pg);

  const where = stockWhere({ q, low });

  const [{ total }] = await db.select({ total: count() }).from(schema.products).where(where);
  const [{ lowCount }] = await db
    .select({ lowCount: count() })
    .from(schema.products)
    .where(and(eq(schema.products.active, true), sql`${schema.products.stockQuantity} <= ${schema.products.minimumStock}`));
  const rows = await db.select().from(schema.products).where(where).orderBy(schema.products.name).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Estoque</h1>
        <div className="flex flex-wrap gap-2">
          <ExportMenu items={[{ tipo: "estoque", label: "Posição de estoque" }]} params={{ q, low }} />
          <Link href="/movimentacoes" className="btn-ghost">Ver movimentações</Link>
        </div>
      </div>

      {lowCount > 0 && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{lowCount} {lowCount === 1 ? "produto com estoque baixo" : "produtos com estoque baixo"}.</span>
          <Link className="font-medium underline" href={low ? "/estoque" : "/estoque?low=1"}>{low ? "Ver todos" : "Ver apenas esses"}</Link>
        </div>
      )}

      <form className="mb-4">
        {low && <input type="hidden" name="low" value="1" />}
        <input name="q" defaultValue={q} placeholder="Buscar por nome ou código" className="input max-w-sm" />
      </form>

      <ul className="space-y-3 md:hidden">
        {rows.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhum produto ativo encontrado.</li>}
        {rows.map((p) => {
          const isLow = Number(p.stockQuantity) <= Number(p.minimumStock);
          return (
            <li key={p.id} className="card flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.name}</p>
                <p className="truncate text-xs text-stone-500">{p.sku}</p>
                <p className={`mt-1 text-sm tabular-nums ${isLow ? "font-semibold text-amber-700" : ""}`}>
                  Saldo: {Number(p.stockQuantity)} {p.unit}
                  <span className="ml-2 font-normal text-stone-500">· mín. {Number(p.minimumStock)}</span>
                </p>
              </div>
              <StockDialog productId={p.id} name={p.name} current={Number(p.stockQuantity)} unit={p.unit} />
            </li>
          );
        })}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Produto</th>
              <th className="px-4 py-3 text-right font-medium">Saldo</th>
              <th className="px-4 py-3 text-right font-medium">Mínimo</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-10 text-center text-stone-500">Nenhum produto ativo encontrado.</td></tr>}
            {rows.map((p) => {
              const isLow = Number(p.stockQuantity) <= Number(p.minimumStock);
              return (
                <tr key={p.id}>
                  <td className="px-4 py-3"><p className="font-medium">{p.name}</p><p className="text-xs text-stone-500">{p.sku}</p></td>
                  <td className={`px-4 py-3 text-right tabular-nums ${isLow ? "font-semibold text-amber-700" : ""}`}>{Number(p.stockQuantity)} {p.unit}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-stone-500">{Number(p.minimumStock)}</td>
                  <td className="px-4 py-3"><StockDialog productId={p.id} name={p.name} current={Number(p.stockQuantity)} unit={p.unit} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} params={{ q, low }} />
    </div>
  );
}
