import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { fmtDateTime } from "@/lib/labels";
import { getTabSettings, listOpenTabs } from "@/lib/tabs";
import { brl } from "@/lib/utils";
import { AutoRefresh } from "./auto-refresh";
import { NewTab } from "./new-tab";

export const dynamic = "force-dynamic";

export default async function ComandasPage() {
  await requirePermission("comandas");
  const settings = await getTabSettings();
  if (!settings.enabled) {
    return (
      <div className="mx-auto mt-16 max-w-md text-center">
        <ClipboardList className="mx-auto h-12 w-12 text-stone-400" />
        <h1 className="mt-4 text-xl font-semibold">Comandas desativadas</h1>
        <p className="mt-2 text-sm text-stone-500">Peça ao administrador para ativar “Usar comandas / mesas” em Configurações.</p>
      </div>
    );
  }
  const tabs = await listOpenTabs();
  return (
    <div className="mx-auto max-w-6xl">
      <AutoRefresh />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Comandas / Mesas</h1>
          <p className="mt-1 text-sm text-stone-500">{tabs.length} {tabs.length === 1 ? "conta aberta" : "contas abertas"}</p>
        </div>
        <NewTab />
      </div>

      {tabs.length === 0 ? (
        <div className="card px-4 py-12 text-center text-sm text-stone-500">Nenhuma comanda aberta. Digite o nome da mesa acima e toque em “Abrir”.</div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {tabs.map((t) => (
            <li key={t.id}>
              <Link href={`/comandas/${t.id}`} className="card block min-h-24 p-4 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-lg font-semibold">{t.label}</p>
                  {t.unsent > 0 && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{t.unsent} a enviar</span>}
                </div>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{brl(t.total)}</p>
                <p className="mt-1 text-xs text-stone-500">{t.count} {t.count === 1 ? "item" : "itens"} · aberta {fmtDateTime(t.openedAt)} · {t.opener}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
