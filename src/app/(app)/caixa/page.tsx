import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { cashSummary, type CashSummary } from "@/lib/cash";
import { fmtDateTime } from "@/lib/labels";
import { brl } from "@/lib/utils";
import { ExportMenu } from "@/components/export-button";
import { CloseForm } from "./close-form";

export const dynamic = "force-dynamic";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

export default async function CaixaPage() {
  await requirePermission("caixa");
  const [open] = await db.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN"));
  const summary: CashSummary | null = open ? await cashSummary(db, open.id, Number(open.openingAmount)) : null;
  const history = await db
    .select({ c: schema.cashRegisters, user: schema.users.name })
    .from(schema.cashRegisters)
    .leftJoin(schema.users, eq(schema.cashRegisters.openedBy, schema.users.id))
    .where(eq(schema.cashRegisters.status, "CLOSED"))
    .orderBy(desc(schema.cashRegisters.closedAt))
    .limit(20);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="text-2xl font-semibold">Controle de caixa</h1>

      {!open || !summary ? (
        <div className="card p-6">
          <p className="font-medium">Nenhum caixa aberto.</p>
          <p className="mb-4 mt-1 text-sm text-stone-500">Abra um caixa na tela do PDV para começar a vender.</p>
          <Link href="/pdv" className="btn-primary">Ir para o PDV</Link>
        </div>
      ) : (
        <>
          <p className="text-sm text-stone-500">Caixa aberto em {fmtDateTime(open.openedAt)} com {brl(open.openingAmount)} de valor inicial.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Dinheiro" value={brl(summary.cash)} />
            <Stat label="PIX" value={brl(summary.pix)} />
            <Stat label="Crédito" value={brl(summary.credit)} />
            <Stat label="Débito" value={brl(summary.debit)} />
            <Stat label="Faturamento" value={brl(summary.revenue)} hint={`${summary.salesCount} vendas · ${summary.canceledCount} canceladas`} />
            <Stat label="Bonificações" value={`${summary.bonusQty} un.`} hint={`Referência: ${brl(summary.bonusRef)} (fora do faturamento)`} />
            <Stat label="Degustações" value={`${summary.tastingQty} un.`} hint={`Referência: ${brl(summary.tastingRef)} (fora do faturamento)`} />
            <Stat label="Estornos em dinheiro" value={brl(summary.cashRefunds)} />
            <Stat label="Dinheiro esperado" value={brl(summary.expected)} hint="Inicial + dinheiro recebido − estornos" />
          </div>
          <CloseForm expected={summary.expected} />
        </>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Caixas fechados</h2>
          <ExportMenu items={[{ tipo: "caixa", label: "Caixas fechados" }]} />
        </div>
        <ul className="space-y-3 md:hidden">
          {history.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhum caixa fechado ainda.</li>}
          {history.map(({ c }) => {
            const s = c.closingSummary as CashSummary | null;
            const d = Number(c.difference ?? 0);
            return (
              <li key={c.id} className="card p-4 text-sm">
                <p className="text-xs text-stone-500">{fmtDateTime(c.openedAt)} → {fmtDateTime(c.closedAt)}</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                  <span className="text-stone-500">Vendas</span><span className="text-right tabular-nums">{s?.salesCount ?? "—"}</span>
                  <span className="text-stone-500">Faturamento</span><span className="text-right tabular-nums">{s ? brl(s.revenue) : "—"}</span>
                  <span className="text-stone-500">Esperado</span><span className="text-right tabular-nums">{brl(c.expectedAmount ?? 0)}</span>
                  <span className="text-stone-500">Contado</span><span className="text-right tabular-nums">{brl(c.countedAmount ?? 0)}</span>
                  <span className="font-medium">Diferença</span>
                  <span className={`text-right font-semibold tabular-nums ${d < 0 ? "text-red-700" : d > 0 ? "text-blue-700" : ""}`}>{brl(d)}</span>
                </div>
                {c.notes && <p className="mt-2 text-xs text-stone-500">Obs.: {c.notes}</p>}
              </li>
            );
          })}
        </ul>

        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-500">
              <tr>
                {["Abertura", "Fechamento", "Vendas", "Faturamento", "Esperado", "Contado", "Diferença", "Obs."].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {history.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-stone-500">Nenhum caixa fechado ainda.</td></tr>}
              {history.map(({ c }) => {
                const s = c.closingSummary as CashSummary | null;
                const d = Number(c.difference ?? 0);
                return (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(c.openedAt)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(c.closedAt)}</td>
                    <td className="px-4 py-3 tabular-nums">{s?.salesCount ?? "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{s ? brl(s.revenue) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{brl(c.expectedAmount ?? 0)}</td>
                    <td className="px-4 py-3 tabular-nums">{brl(c.countedAmount ?? 0)}</td>
                    <td className={`px-4 py-3 tabular-nums ${d < 0 ? "text-red-700" : d > 0 ? "text-blue-700" : ""}`}>{brl(d)}</td>
                    <td className="px-4 py-3 text-stone-500">{c.notes ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
