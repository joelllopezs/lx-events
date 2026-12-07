import { count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizeParams, pageNum } from "@/lib/params";
import { requirePermission } from "@/lib/auth";
import { brl } from "@/lib/utils";
import { productsWhere } from "@/lib/report-filters";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";
import { CategoryDialog } from "./category-dialog";
import { ProductDialog } from "./product-dialog";
import { ToggleProductButton } from "./toggle-button";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 20;

export default async function ProdutosPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requirePermission("produtos");
  const { q, page: pg } = normalizeParams(await searchParams);
  const page = pageNum(pg);

  const where = productsWhere(q);

  const [{ total }] = await db.select({ total: count() }).from(schema.products).where(where);
  const rows = await db
    .select({ p: schema.products, category: schema.categories.name })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
    .where(where)
    .orderBy(schema.products.name)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const cats = await db.select().from(schema.categories).orderBy(schema.categories.name);
  const activeCats = cats.filter((c) => c.active);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Produtos</h1>
        <div className="flex flex-wrap gap-2">
          <ExportMenu items={[{ tipo: "produtos", label: "Produtos" }]} params={{ q }} />
          <CategoryDialog categories={cats} />
          <ProductDialog categories={activeCats} />
        </div>
      </div>

      <form className="mb-4">
        <input name="q" defaultValue={q} placeholder="Buscar por nome ou código" className="input max-w-sm" />
      </form>

      <ul className="space-y-3 md:hidden">
        {rows.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhum produto encontrado. Use “Novo produto” para cadastrar o primeiro.</li>}
        {rows.map(({ p, category }) => {
          const low = Number(p.stockQuantity) <= Number(p.minimumStock);
          return (
            <li key={p.id} className={`card p-4 ${p.active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-xs text-stone-500">{p.sku} · {category ?? "Sem categoria"}</p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums">{brl(p.salePrice)}</p>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                <span className="tabular-nums">Estoque: {Number(p.stockQuantity)} {p.unit}{p.active && low && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Baixo</span>}</span>
                <span className="text-xs text-stone-500">{p.active ? "Ativo" : "Inativo"}</span>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <ProductDialog categories={activeCats} product={{ ...p, description: p.description, imageUrl: p.imageUrl }} />
                <ToggleProductButton id={p.id} name={p.name} active={p.active} />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Produto</th>
              <th className="px-4 py-3 font-medium">Categoria</th>
              <th className="px-4 py-3 text-right font-medium">Preço</th>
              <th className="px-4 py-3 text-right font-medium">Estoque</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-stone-500">Nenhum produto encontrado. Use “Novo produto” para cadastrar o primeiro.</td></tr>
            )}
            {rows.map(({ p, category }) => {
              const low = Number(p.stockQuantity) <= Number(p.minimumStock);
              return (
                <tr key={p.id} className={p.active ? "" : "text-stone-400"}>
                  <td className="px-4 py-3"><p className="font-medium">{p.name}</p><p className="text-xs text-stone-500">{p.sku}</p></td>
                  <td className="px-4 py-3">{category ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{brl(p.salePrice)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {Number(p.stockQuantity)} {p.unit}
                    {p.active && low && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Baixo</span>}
                  </td>
                  <td className="px-4 py-3">{p.active ? "Ativo" : "Inativo"}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <ProductDialog categories={activeCats} product={{ ...p, description: p.description, imageUrl: p.imageUrl }} />
                      <ToggleProductButton id={p.id} name={p.name} active={p.active} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} params={{ q }} />
    </div>
  );
}
