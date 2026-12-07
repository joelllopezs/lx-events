"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, Printer, Utensils } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { printReceipt } from "@/lib/print";
import { brl } from "@/lib/utils";
import { cancelSaleAction } from "./actions";

export type SaleVM = {
  id: string; code: string; date: string; status: "COMPLETED" | "CANCELED"; method: string;
  subtotal: number; discount: number; serviceFee: number; total: number; received: number | null; change: number | null;
  user: string; canceledAt: string | null; cancelReason: string | null; canCancel: boolean;
  items: { name: string; qty: number; original: number; applied: number; total: number; isBonus: boolean; isTasting: boolean }[];
};

export function SaleDetail({ sale }: { sale: SaleVM }) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function cancel() {
    setError("");
    start(async () => {
      const r = await cancelSaleAction(sale.id, reason);
      if (!r.ok) return setError(r.error);
      toast("Venda cancelada e estoque estornado.");
      setConfirming(false);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button className="btn-ghost px-3 py-1.5" onClick={() => setOpen(true)}>Detalhes</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Venda ${sale.code}`}>
        <div className="space-y-3 text-sm">
          <div className="flex justify-between text-stone-500">
            <span>{sale.date} · {sale.user}</span>
            <span className={sale.status === "CANCELED" ? "font-medium text-red-600" : "font-medium text-green-700"}>{sale.status === "CANCELED" ? "Cancelada" : "Concluída"}</span>
          </div>
          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {sale.items.map((i, k) => (
              <li key={k} className="flex items-start justify-between gap-3 px-3 py-2">
                <div>
                  <p className="font-medium">{i.qty}× {i.name}</p>
                  {i.isBonus ? (
                    <p className="flex items-center gap-1 text-xs text-amber-800"><Gift className="h-3 w-3" /> Bonificação · ref. {brl(i.original)} cada</p>
                  ) : i.isTasting ? (
                    <p className="flex items-center gap-1 text-xs text-amber-800"><Utensils className="h-3 w-3" /> Degustação · ref. {brl(i.original)} cada</p>
                  ) : (
                    <p className="text-xs text-stone-500">{brl(i.applied)} cada</p>
                  )}
                </div>
                <span className="tabular-nums">{brl(i.total)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1">
            <Row l="Subtotal" v={brl(sale.subtotal)} />
            {sale.discount > 0 && <Row l="Desconto" v={`− ${brl(sale.discount)}`} />}
            {sale.serviceFee > 0 && <Row l="Taxa de serviço" v={brl(sale.serviceFee)} />}
            <Row l="Total" v={brl(sale.total)} bold />
            <Row l="Pagamento" v={sale.method} />
            {sale.received !== null && <Row l="Valor recebido" v={brl(sale.received)} />}
            {sale.change !== null && <Row l="Troco" v={brl(sale.change)} />}
          </div>
          {sale.status === "CANCELED" && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">Cancelada em {sale.canceledAt}. Motivo: {sale.cancelReason}</p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button className="btn-ghost justify-center border border-stone-300" onClick={() => printReceipt(sale.id, "recibo")}><Printer className="h-4 w-4" /> Recibo</button>
            <button className="btn-ghost justify-center border border-stone-300" onClick={() => printReceipt(sale.id, "pedido")}><Printer className="h-4 w-4" /> Pedido</button>
            <a className="btn-ghost justify-center border border-stone-300" href={`/recibo/${sale.id}`} target="_blank" rel="noreferrer">Visualizar</a>
          </div>
          {sale.canCancel && sale.status === "COMPLETED" && (
            <button className="btn-ghost w-full border-red-300 text-red-700 hover:bg-red-50" onClick={() => setConfirming(true)}>Cancelar venda</button>
          )}
        </div>
      </Modal>

      <Modal open={confirming} onClose={() => !pending && setConfirming(false)} title="Cancelar venda?">
        <div className="space-y-3">
          <p className="text-sm text-stone-600">A venda {sale.code} será marcada como cancelada, o estoque dos itens será devolvido e ela deixará de contar no faturamento. O registro original é mantido.</p>
          <div>
            <label className="label" htmlFor="why">Motivo do cancelamento</label>
            <input id="why" className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" disabled={pending} onClick={() => setConfirming(false)}>Voltar</button>
            <button className="btn bg-red-600 text-white hover:bg-red-700" disabled={pending} onClick={cancel}>Confirmar cancelamento</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function Row({ l, v, bold }: { l: string; v: string; bold?: boolean }) {
  return <div className={`flex justify-between ${bold ? "text-base font-semibold" : ""}`}><span className="text-stone-500">{l}</span><span className="tabular-nums">{v}</span></div>;
}
