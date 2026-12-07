import { count, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizeParams, pageNum } from "@/lib/params";
import { requirePermission } from "@/lib/auth";
import { fmtDateTime, saleCode } from "@/lib/labels";
import { bonusWhere } from "@/lib/report-filters";
import { brl } from "@/lib/utils";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

export default async function BonificacoesPage({ searchParams }: { searchParams: Promise<{ q?: string; de?: string; ate?: string; page?: string }> }) {
  const user = await requirePermission("bonificacoes");
  const { q, de, ate, page: pg } = normalizeParams(await searchParams);
  const page = pageNum(pg);
  const { saleItems: I, sales: S, products: P } = schema;

  const where = bonusWhere(user, { q, de, ate });

  const [tot] = await db
    .select({
      n: count(),
      qty: sql<string>`coalesce(sum(${I.quantity}), 0)`,
      ref: sql<string>`coalesce(sum(${I.quantity} * ${I.originalUnitPrice}), 0)`,
      charged: sql<string>`coalesce(sum(${I.total}), 0)`,
    })
    .from(I).innerJoin(S, eq(I.saleId, S.id)).innerJoin(P, eq(I.productId, P.id)).where(where);

  const rows = await db
    .select({ i: I, s: S, product: P.name, user: schema.users.name })
    .from(I)
    .innerJoin(S, eq(I.saleId, S.id))
    .innerJoin(P, eq(I.productId, P.id))
    .leftJoin(schema.users, eq(S.createdBy, schema.users.id))
    .where(where)
    .orderBy(desc(S.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Bonificações</h1>
        <ExportMenu items={[{ tipo: "bonificacoes", label: "Bonificações" }]} params={{ q, de, ate }} />
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-sm text-stone-500">Quantidade bonificada</p><p className="mt-1 text-xl font-semibold tabular-nums">{Number(tot.qty)}</p></div>
        <div className="card p-4"><p className="text-sm text-stone-500">Valor efetivamente cobrado</p><p className="mt-1 text-xl font-semibold tabular-nums">{brl(tot.charged)}</p></div>
        <div className="card p-4"><p className="text-sm text-stone-500">Valor de referência</p><p className="mt-1 text-xl font-semibold tabular-nums">{brl(tot.ref)}</p><p className="text-xs text-stone-500">Não faz parte do faturamento</p></div>
      </div>

      <form className="mb-4 flex flex-wrap items-end gap-2">
        <div><label className="label" htmlFor="q">Produto</label><input id="q" name="q" defaultValue={q} className="input sm:w-52" /></div>
        <div><label className="label" htmlFor="de">De</label><input id="de" type="date" name="de" defaultValue={de} className="input" /></div>
        <div><label className="label" htmlFor="ate">Até</label><input id="ate" type="date" name="ate" defaultValue={ate} className="input" /></div>
        <button className="btn-primary">Filtrar</button>
      </form>

      <ul className="space-y-3 md:hidden">
        {rows.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhuma bonificação registrada.</li>}
        {rows.map(({ i, s, product, user: u }) => (
          <li key={i.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{Number(i.quantity)}× {product}</p>
                <p className="text-xs text-stone-500">Venda {saleCode(s.saleNumber)} · {fmtDateTime(s.createdAt)}</p>
              </div>
              <p className="shrink-0 text-sm tabular-nums text-stone-600">Ref. {brl(Number(i.quantity) * Number(i.originalUnitPrice))}</p>
            </div>
            <p className="mt-1 text-xs text-stone-500">Cobrado {brl(i.total)} · {u ?? "—"}</p>
          </li>
        ))}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              {["Data", "Venda", "Produto", "Qtd.", "Cobrado", "Referência", "Responsável"].map((h) => (
                <th key={h} className={`px-4 py-3 font-medium ${["Qtd.", "Cobrado", "Referência"].includes(h) ? "text-right" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-stone-500">Nenhuma bonificação registrada.</td></tr>}
            {rows.map(({ i, s, product, user: u }) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(s.createdAt)}</td>
                <td className="px-4 py-3">{saleCode(s.saleNumber)}</td>
                <td className="px-4 py-3">{product}</td>
                <td className="px-4 py-3 text-right tabular-nums">{Number(i.quantity)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{brl(i.total)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{brl(Number(i.quantity) * Number(i.originalUnitPrice))}</td>
                <td className="px-4 py-3">{u ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(tot.n / PAGE_SIZE)} params={{ q, de, ate }} />
    </div>
  );
}
