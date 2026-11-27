import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { brl, cn } from "@/lib/utils";

export const fmtQty = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export const fmtDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");

/** Variação percentual contra o período anterior. */
export function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev <= 0) {
    return cur > 0 ? <span className="text-xs text-stone-500">novo no período</span> : <span className="text-xs text-stone-400">sem base de comparação</span>;
  }
  const pct = ((cur - prev) / prev) * 100;
  if (Math.abs(pct) < 0.05) return <span className="inline-flex items-center gap-0.5 text-xs text-stone-500"><Minus className="h-3 w-3" />igual ao anterior</span>;
  const up = pct > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-green-700" : "text-red-700")}>
      <Icon className="h-3.5 w-3.5" />
      {Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% <span className="font-normal text-stone-500">vs. anterior</span>
    </span>
  );
}

export function Kpi({ label, value, children, accent }: { label: string; value: string; children?: React.ReactNode; accent?: boolean }) {
  return (
    <div className={cn("card p-4", accent && "border-espresso/30 bg-espresso-soft/60")}>
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {children && <div className="mt-1 min-h-4 text-xs text-stone-500">{children}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("card p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-8 text-center text-sm text-stone-500">{children}</p>;

/** Barras horizontais (ranking). */
export function BarList({ rows }: { rows: { label: string; value: number; display: string; sub?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="shrink-0 font-medium tabular-nums">{r.display}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100" role="presentation">
            <div className="h-full rounded-full bg-espresso" style={{ width: `${max > 0 ? Math.max((r.value / max) * 100, 2) : 0}%` }} />
          </div>
          {r.sub && <p className="mt-0.5 text-xs text-stone-500">{r.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Faturamento por dia. Em períodos longos mostra só alguns rótulos para não poluir. */
export function DailyChart({ data }: { data: { day: string; total: number; count: number }[] }) {
  const max = Math.max(...data.map((d) => d.total), 0);
  const step = data.length <= 10 ? 1 : data.length <= 16 ? 2 : 5;
  const todayIdx = data.length - 1;
  if (max === 0) return <Empty>Nenhuma venda no período.</Empty>;
  return (
    <div>
      <div className="flex h-48 items-end gap-1 sm:gap-1.5" role="img" aria-label={`Faturamento por dia, máximo ${brl(max)}`}>
        {data.map((d, i) => (
          <div key={d.day} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${fmtDay(d.day)} · ${brl(d.total)} · ${d.count} ${d.count === 1 ? "venda" : "vendas"}`}>
            <div
              className={cn("w-full rounded-t transition-colors", i === todayIdx ? "bg-espresso" : "bg-espresso/55 group-hover:bg-espresso")}
              style={{ height: `${d.total > 0 ? Math.max((d.total / max) * 100, 2) : 0}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1 sm:gap-1.5 text-[11px] text-stone-500">
        {data.map((d, i) => (
          <div key={d.day} className="min-w-0 flex-1 text-center">
            {(i % step === 0 || i === todayIdx) && (data.length <= 10 ? (
              <><span className="block leading-tight">{fmtDay(d.day)}</span><span className="block capitalize leading-tight text-stone-400">{weekday(d.day)}</span></>
            ) : (
              <span className="block whitespace-nowrap leading-tight">{fmtDay(d.day)}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Vendas por hora do dia: mostra os horários de pico. */
export function HourlyChart({ data }: { data: { hour: number; total: number; count: number }[] }) {
  const active = data.filter((h) => h.count > 0).map((h) => h.hour);
  if (active.length === 0) return <Empty>Sem vendas no período.</Empty>;
  const from = Math.min(6, ...active);
  const to = Math.max(20, ...active);
  const slice = data.filter((h) => h.hour >= from && h.hour <= to);
  const max = Math.max(...slice.map((h) => h.count));
  const peak = slice.reduce((a, b) => (b.count > a.count ? b : a));
  return (
    <div>
      <p className="mb-3 text-sm text-stone-600">
        Horário de pico: <strong className="font-semibold text-ink">{String(peak.hour).padStart(2, "0")}h</strong> ({peak.count} {peak.count === 1 ? "venda" : "vendas"})
      </p>
      <div className="flex h-28 items-end gap-0.5" role="img" aria-label="Quantidade de vendas por hora">
        {slice.map((h) => (
          <div key={h.hour} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${String(h.hour).padStart(2, "0")}h · ${h.count} vendas · ${brl(h.total)}`}>
            <div className={cn("w-full rounded-t", h.hour === peak.hour ? "bg-espresso" : "bg-espresso/40")} style={{ height: `${h.count > 0 ? Math.max((h.count / max) * 100, 4) : 0}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-0.5 text-[10px] text-stone-500">
        {slice.map((h) => (
          <div key={h.hour} className="min-w-0 flex-1 text-center">{h.hour % 2 === 0 ? h.hour : ""}</div>
        ))}
      </div>
    </div>
  );
}
