import { count, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizeParams, pageNum } from "@/lib/params";
import { requirePermission } from "@/lib/auth";
import { fmtDateTime, paymentLabel, saleCode } from "@/lib/labels";
import { salesWhere } from "@/lib/report-filters";
import { can } from "@/lib/permissions";
import { brl } from "@/lib/utils";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";
import { SaleDetail, type SaleVM } from "./sale-detail";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 20;

export default async function VendasPage({ searchParams }: { searchParams: Promise<{ q?: string; de?: string; ate?: string; status?: string; page?: string }> }) {
  const user = await requirePermission("vendas");
  const { q, de, ate, status, page: pg } = normalizeParams(await searchParams);
  const page = pageNum(pg);
  const S = schema.sales;
  const where = salesWhere(user, { q, de, ate, status });

  const [{ total }] = await db.select({ total: count() }).from(S).where(where);
  const rows = await db
    .select({ s: S, user: schema.users.name, cashStatus: schema.cashRegisters.status })
    .from(S)
    .leftJoin(schema.users, eq(S.createdBy, schema.users.id))
    .leftJoin(schema.cashRegisters, eq(S.cashRegisterId, schema.cashRegisters.id))
    .where(where)
    .orderBy(desc(S.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const ids = rows.map((r) => r.s.id);
  const items = ids.length
    ? await db
        .select({ i: schema.saleItems, name: schema.products.name })
        .from(schema.saleItems)
        .innerJoin(schema.products, eq(schema.saleItems.productId, schema.products.id))
        .where(inArray(schema.saleItems.saleId, ids))
    : [];
  const itemsBySale = new Map<string, typeof items>();
  items.forEach((x) => itemsBySale.set(x.i.saleId, [...(itemsBySale.get(x.i.saleId) ?? []), x]));

  const vms = rows.map(({ s, user: uname, cashStatus }) => {
    const its = itemsBySale.get(s.id) ?? [];
    const vm: SaleVM = {
      id: s.id, code: saleCode(s.saleNumber), date: fmtDateTime(s.createdAt), status: s.status,
      method: paymentLabel(s.paymentMethod, its.map((x) => x.i)),
      subtotal: Number(s.subtotal), discount: Number(s.discount), serviceFee: Number(s.serviceFee), total: Number(s.total),
      received: s.amountReceived === null ? null : Number(s.amountReceived),
      change: s.changeAmount === null ? null : Number(s.changeAmount),
      user: uname ?? "—", canceledAt: s.canceledAt ? fmtDateTime(s.canceledAt) : null, cancelReason: s.cancelReason,
      canCancel: can(user, "cancelar_vendas") && cashStatus === "OPEN",
      items: its.map(({ i, name }) => ({ name, qty: Number(i.quantity), original: Number(i.originalUnitPrice), applied: Number(i.appliedUnitPrice), total: Number(i.total), isBonus: i.isBonus, isTasting: i.isTasting })),
    };
    return vm;
  });

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vendas</h1>
        <ExportMenu items={[{ tipo: "vendas", label: "Vendas" }, { tipo: "vendas-itens", label: "Itens vendidos" }]} params={{ q, de, ate, status }} />
      </div>
      <form className="mb-4 grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
        <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="q">Código ou produto</label><input id="q" name="q" defaultValue={q} className="input sm:w-52" placeholder="Ex.: 12 ou Café" /></div>
        <div><label className="label" htmlFor="de">De</label><input id="de" type="date" name="de" defaultValue={de} className="input" /></div>
        <div><label className="label" htmlFor="ate">Até</label><input id="ate" type="date" name="ate" defaultValue={ate} className="input" /></div>
        <div><label className="label" htmlFor="st">Situação</label>
          <select id="st" name="status" defaultValue={status ?? ""} className="input"><option value="">Todas</option><option value="COMPLETED">Concluídas</option><option value="CANCELED">Canceladas</option></select>
        </div>
        <button className="btn-primary col-span-2 sm:col-span-1">Filtrar</button>
      </form>

      <ul className="space-y-3 md:hidden">
        {vms.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhuma venda encontrada.</li>}
        {vms.map((v) => (
          <li key={v.id} className={`card p-4 ${v.status === "CANCELED" ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{v.code}{v.status === "CANCELED" && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Cancelada</span>}</p>
                <p className="text-xs text-stone-500">{v.date} · {v.user}</p>
              </div>
              <p className={`shrink-0 text-lg font-semibold tabular-nums ${v.status === "CANCELED" ? "line-through" : ""}`}>{brl(v.total)}</p>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-stone-600">{v.items.map((i) => `${i.qty}× ${i.name}${i.isBonus ? " (brinde)" : i.isTasting ? " (degustação)" : ""}`).join(", ")}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-stone-500">{v.method}{v.change !== null && v.change > 0 ? ` · troco ${brl(v.change)}` : ""}</span>
              <SaleDetail sale={v} />
            </div>
          </li>
        ))}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              {["Código", "Data e hora", "Produtos", "Qtd.", "Total", "Pagamento", "Recebido", "Troco", "Responsável", "Situação", ""].map((h, i) => (
                <th key={i} className={`px-3 py-3 font-medium sm:px-4 ${["Qtd.", "Total", "Recebido", "Troco"].includes(h) ? "text-right" : ""} ${["Qtd.", "Recebido", "Troco", "Responsável", "Situação"].includes(h) ? "hidden lg:table-cell" : ""} ${["Produtos"].includes(h) ? "hidden sm:table-cell" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {vms.length === 0 && <tr><td colSpan={11} className="px-4 py-10 text-center text-stone-500">Nenhuma venda encontrada.</td></tr>}
            {vms.map((v) => (
              <tr key={v.id} className={v.status === "CANCELED" ? "text-stone-400" : ""}>
                <td className="whitespace-nowrap px-4 py-3 font-medium">{v.code}</td>
                <td className="whitespace-nowrap px-4 py-3">{v.date}</td>
                <td className="hidden max-w-xs truncate px-4 py-3 sm:table-cell">{v.items.map((i) => `${i.qty}× ${i.name}${i.isBonus ? " (brinde)" : i.isTasting ? " (degustação)" : ""}`).join(", ")}</td>
                <td className="hidden px-4 py-3 text-right tabular-nums lg:table-cell">{v.items.reduce((s, i) => s + i.qty, 0)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{brl(v.total)}</td>
                <td className="px-4 py-3">{v.method}</td>
                <td className="hidden px-4 py-3 text-right tabular-nums lg:table-cell">{v.received === null ? "—" : brl(v.received)}</td>
                <td className="hidden px-4 py-3 text-right tabular-nums lg:table-cell">{v.change === null ? "—" : brl(v.change)}</td>
                <td className="hidden px-4 py-3 lg:table-cell">{v.user}</td>
                <td className="hidden px-4 py-3 lg:table-cell">{v.status === "CANCELED" ? "Cancelada" : "Concluída"}</td>
                <td className="px-4 py-3"><SaleDetail sale={v} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} params={{ q, de, ate, status }} />
    </div>
  );
}
