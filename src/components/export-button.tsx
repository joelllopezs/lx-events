import { ChevronDown, Download } from "lucide-react";

type Item = { tipo: string; label: string };

/** Menu "Exportar" (Excel ou CSV) que reaproveita os filtros atuais da tela. Sem JavaScript no cliente. */
export function ExportMenu({ items, params }: { items: Item[]; params?: Record<string, string | undefined> }) {
  const href = (tipo: string, formato: "xlsx" | "csv") => {
    const sp = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => v && sp.set(k, v));
    sp.set("formato", formato);
    return `/exportar/${tipo}?${sp.toString()}`;
  };
  return (
    <details className="relative">
      <summary className="btn-ghost cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <Download className="h-4 w-4" aria-hidden /> Exportar <ChevronDown className="h-4 w-4" aria-hidden />
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-stone-200 bg-white p-2 shadow-lg">
        <p className="px-2 pb-1 pt-0.5 text-xs text-stone-500">Respeita os filtros aplicados na tela.</p>
        {items.map((it) => (
          <div key={it.tipo} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-stone-50">
            <span>{it.label}</span>
            <span className="flex gap-1">
              <a href={href(it.tipo, "xlsx")} download className="rounded-md border border-stone-300 px-2 py-1 text-xs font-medium hover:bg-stone-100">Excel</a>
              <a href={href(it.tipo, "csv")} download className="rounded-md border border-stone-300 px-2 py-1 text-xs font-medium hover:bg-stone-100">CSV</a>
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
