import Link from "next/link";
import { AlertTriangle, Boxes, Coffee, Gift, Receipt, Wallet } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { normalizeParams } from "@/lib/params";
import { fmtDateTime, PAYMENT_LABELS, saleCode } from "@/lib/labels";
import { brl, cn } from "@/lib/utils";
import { getDashboard, parsePeriod, PERIODS, type PeriodKey } from "./_dashboard/data";
import { BarList, DailyChart, Delta, Empty, fmtDay, fmtQty, HourlyChart, Kpi, Panel } from "./_dashboard/widgets";

export const dynamic = "force-dynamic";

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const user = await requirePermission("dashboard");
  const key: PeriodKey = parsePeriod(normalizeParams(await searchParams).periodo);
  const d = await getDashboard(user, key);
  const { totals: t, prevTotals: p, extra } = d;

  const ticket = t.count ? t.revenue / t.count : 0;
  const prevTicket = p.count ? p.revenue / p.count : 0;
  const profit = extra ? t.revenue - extra.cost : 0;
  const margin = extra && t.revenue > 0 ? (profit / t.revenue) * 100 : 0;
  const periodText = d.range.n === 1 ? fmtDay(d.range.to) : `${fmtDay(d.range.from)} a ${fmtDay(d.range.to)}`;
  const totalPay = d.payments.reduce((s, x) => s + x.total, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Cabeçalho + filtro de período */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{greeting()}, {user.name}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {d.admin ? "Visão geral da loja" : "Suas vendas"} · {periodText}
          </p>
        </div>
        <nav aria-label="Período" className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
          {(Object.keys(PERIODS) as PeriodKey[]).map((k) => (
            <Link
              key={k}
              href={k === "7d" ? "/" : `/?periodo=${k}`}
              aria-current={k === key ? "true" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", k === key ? "bg-espresso font-medium text-white" : "text-stone-600 hover:bg-stone-100")}
            >
              {PERIODS[k].label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Situação do caixa + alertas */}
      <div className="grid gap-3 lg:grid-cols-2">
        {d.openCash ? (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-green-200 bg-green-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-green-100 text-green-700"><Wallet className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-medium text-green-900">Caixa aberto</p>
                <p className="text-xs text-green-800">Desde {fmtDateTime(d.openCash.openedAt)} · {d.openCash.summary.salesCount} vendas · {brl(d.openCash.summary.revenue)}</p>
              </div>
            </div>
            <Link href="/caixa" className="text-sm font-medium text-green-900 underline">Ver caixa</Link>
          </div>
        ) : (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><Wallet className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-medium text-amber-900">Nenhum caixa aberto</p>
                <p className="text-xs text-amber-800">Abra um caixa no PDV para começar a vender.</p>
              </div>
            </div>
            <Link href="/pdv" className="btn-primary !py-2">Abrir PDV</Link>
          </div>
        )}
        {extra && extra.lowCount > 0 ? (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><AlertTriangle className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-medium text-amber-900">{extra.lowCount} {extra.lowCount === 1 ? "produto com estoque baixo" : "produtos com estoque baixo"}</p>
                <p className="text-xs text-amber-800">No mínimo ou abaixo do mínimo configurado.</p>
              </div>
            </div>
            <Link href="/estoque?low=1" className="text-sm font-medium text-amber-900 underline">Ver produtos</Link>
          </div>
        ) : (
          <div className="card flex flex-wrap items-center gap-2 p-4">
            <Link href="/pdv" className="btn-primary !py-2"><Coffee className="h-4 w-4" />Nova venda</Link>
            <Link href="/vendas" className="btn-ghost !py-2"><Receipt className="h-4 w-4" />Vendas</Link>
            <Link href="/bonificacoes" className="btn-ghost !py-2"><Gift className="h-4 w-4" />Bonificações</Link>
          </div>
        )}
      </div>

      {/* Indicadores */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Faturamento" value={brl(t.revenue)} accent><Delta cur={t.revenue} prev={p.revenue} /></Kpi>
        <Kpi label="Vendas" value={String(t.count)}><Delta cur={t.count} prev={p.count} /></Kpi>
        <Kpi label="Ticket médio" value={brl(ticket)}><Delta cur={ticket} prev={prevTicket} /></Kpi>
        {extra ? (
          <Kpi label="Lucro bruto estimado" value={brl(profit)}>
            {t.revenue > 0 ? `Margem de ${margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% sobre o custo atual` : "Sem vendas no período"}
          </Kpi>
        ) : (
          <Kpi label="Descontos concedidos" value={brl(t.discount)}>{t.discount > 0 ? "Já abatidos do faturamento" : "Nenhum desconto"}</Kpi>
        )}
        <Kpi label="Bonificações" value={`${fmtQty(d.bonus.qty)} un.`}>Referência {brl(d.bonus.ref)} · fora do faturamento</Kpi>
        <Kpi label="Cancelamentos" value={String(d.canceled.count)}>{d.canceled.count > 0 ? `${brl(d.canceled.value)} estornados` : "Nenhuma venda cancelada"}</Kpi>
        {extra ? (
          <>
            <Kpi label="Descontos concedidos" value={brl(t.discount)}>{t.discount > 0 ? "Já abatidos do faturamento" : "Nenhum desconto"}</Kpi>
            <Kpi label="Valor em estoque (custo)" value={brl(extra.stockValue)}>Produtos ativos</Kpi>
          </>
        ) : (
          <>
            <Kpi label="Dinheiro no caixa" value={d.openCash ? brl(d.openCash.summary.expected) : "—"}>{d.openCash ? "Esperado agora" : "Caixa fechado"}</Kpi>
            <Kpi label="Caixa aberto" value={d.openCash ? brl(d.openCash.summary.revenue) : "—"}>Faturamento do turno</Kpi>
          </>
        )}
      </div>

      {/* Gráficos */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Faturamento por dia" className="lg:col-span-2">
          <DailyChart data={d.series} />
        </Panel>
        <Panel title="Formas de pagamento">
          {d.payments.length === 0 ? <Empty>Nenhuma venda no período.</Empty> : (
            <BarList
              rows={d.payments.map((x) => ({
                label: PAYMENT_LABELS[x.method] ?? x.method,
                value: x.total,
                display: brl(x.total),
                sub: `${totalPay > 0 ? ((x.total / totalPay) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : 0}% · ${x.count} ${x.count === 1 ? "venda" : "vendas"}`,
              }))}
            />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Produtos mais vendidos">
          {d.topProducts.length === 0 ? <Empty>Nenhuma venda no período.</Empty> : (
            <BarList rows={d.topProducts.map((x) => ({ label: x.name, value: x.total, display: brl(x.total), sub: `${fmtQty(x.qty)} un.` }))} />
          )}
        </Panel>
        <Panel title="Faturamento por categoria">
          {d.byCategory.length === 0 ? <Empty>Nenhuma venda no período.</Empty> : (
            <BarList rows={d.byCategory.map((x) => ({ label: x.name, value: x.total, display: brl(x.total) }))} />
          )}
        </Panel>
        <Panel title="Horários de movimento">
          <HourlyChart data={d.hours} />
        </Panel>
      </div>

      {/* Admin: estoque baixo + operadores */}
      {extra && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Estoque baixo" action={<Link href="/estoque" className="inline-flex items-center gap-1 text-sm text-espresso underline"><Boxes className="h-4 w-4" />Estoque</Link>}>
            {extra.low.length === 0 ? <Empty>Todos os produtos acima do mínimo.</Empty> : (
              <ul className="divide-y divide-stone-100 text-sm">
                {extra.low.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="truncate">{x.name}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className={cn("font-medium", x.stock <= 0 ? "text-red-700" : "text-amber-700")}>{fmtQty(x.stock)}</span>
                      <span className="text-stone-500"> / mín. {fmtQty(x.min)} {x.unit}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Vendas por operador">
            {extra.operators.length === 0 ? <Empty>Nenhuma venda no período.</Empty> : (
              <BarList rows={extra.operators.map((o) => ({ label: o.name, value: o.total, display: brl(o.total), sub: `${o.count} ${o.count === 1 ? "venda" : "vendas"} · ticket ${brl(o.count ? o.total / o.count : 0)}` }))} />
            )}
          </Panel>
        </div>
      )}

      {/* Últimas vendas */}
      <Panel title="Últimas vendas" action={<Link href="/vendas" className="text-sm text-espresso underline">Ver todas</Link>}>
        <ul className="divide-y divide-stone-100 md:hidden">
          {d.recent.length === 0 && <li className="py-6 text-center text-sm text-stone-500">Nenhuma venda registrada ainda.</li>}
          {d.recent.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{saleCode(s.number)}
                  <span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs font-medium", s.status === "COMPLETED" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>{s.status === "COMPLETED" ? "Concluída" : "Cancelada"}</span>
                </p>
                <p className="truncate text-xs text-stone-500">{fmtDateTime(s.at)} · {s.method ? PAYMENT_LABELS[s.method] : "—"} · {s.user ?? "—"}</p>
              </div>
              <span className={cn("shrink-0 font-semibold tabular-nums", s.status === "CANCELED" && "text-stone-400 line-through")}>{brl(s.total)}</span>
            </li>
          ))}
        </ul>
        <div className="-mx-5 hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Venda</th>
                <th className="px-5 py-2.5 font-medium">Data</th>
                <th className="px-5 py-2.5 font-medium">Pagamento</th>
                <th className="px-5 py-2.5 font-medium">Operador</th>
                <th className="px-5 py-2.5 text-right font-medium">Total</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {d.recent.length === 0 && <tr><td colSpan={6} className="px-5 py-8 text-center text-stone-500">Nenhuma venda registrada ainda.</td></tr>}
              {d.recent.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-2.5">{saleCode(s.number)}</td>
                  <td className="whitespace-nowrap px-5 py-2.5">{fmtDateTime(s.at)}</td>
                  <td className="px-5 py-2.5">{s.method ? PAYMENT_LABELS[s.method] : "—"}</td>
                  <td className="px-5 py-2.5">{s.user ?? "—"}</td>
                  <td className={cn("px-5 py-2.5 text-right tabular-nums", s.status === "CANCELED" && "text-stone-400 line-through")}>{brl(s.total)}</td>
                  <td className="px-5 py-2.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", s.status === "COMPLETED" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>
                      {s.status === "COMPLETED" ? "Concluída" : "Cancelada"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
