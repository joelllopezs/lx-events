"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { toast } from "@/components/ui";
import { RECEIPT_LIMITS, type ReceiptSettings } from "@/lib/receipt-config";
import { saveReceiptSettingsAction } from "./actions";

export function ReceiptForm({ initial }: { initial: ReceiptSettings }) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof ReceiptSettings>(k: K, val: ReceiptSettings[K]) => setV((p) => ({ ...p, [k]: val }));
  const L = RECEIPT_LIMITS;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const r = await saveReceiptSettingsAction(v);
      if (!r.ok) return setError(r.error);
      toast("Configurações de recibo salvas.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="card mt-5 space-y-3 p-5">
      <div className="flex items-center gap-2">
        <Printer className="h-5 w-5 text-stone-500" />
        <h2 className="text-lg font-semibold">Recibo e impressão</h2>
      </div>
      <p className="text-sm text-stone-500">Dados que aparecem no cupom. O cupom sempre sai com o aviso &quot;não é documento fiscal&quot;.</p>

      <div><label className="label" htmlFor="r-name">Nome do estabelecimento</label><input id="r-name" className="input" value={v.name} maxLength={L.name} onChange={(e) => set("name", e.target.value)} required /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="r-doc">CNPJ / CPF (opcional)</label><input id="r-doc" className="input" value={v.doc} maxLength={L.doc} onChange={(e) => set("doc", e.target.value)} /></div>
        <div><label className="label" htmlFor="r-phone">Telefone (opcional)</label><input id="r-phone" className="input" value={v.phone} maxLength={L.phone} onChange={(e) => set("phone", e.target.value)} /></div>
      </div>
      <div><label className="label" htmlFor="r-addr">Endereço (opcional)</label><input id="r-addr" className="input" value={v.address} maxLength={L.address} onChange={(e) => set("address", e.target.value)} /></div>
      <div><label className="label" htmlFor="r-foot">Mensagem no rodapé</label><input id="r-foot" className="input" value={v.footer} maxLength={L.footer} onChange={(e) => set("footer", e.target.value)} /></div>

      <div>
        <label className="label" htmlFor="r-width">Largura do papel</label>
        <select id="r-width" className="input" value={v.width} onChange={(e) => set("width", e.target.value as "58" | "80")}>
          <option value="80">80 mm (impressora térmica padrão)</option>
          <option value="58">58 mm (impressora térmica pequena)</option>
        </select>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#5b3a29]" checked={v.autoPrint} onChange={(e) => set("autoPrint", e.target.checked)} />Abrir a impressão automaticamente ao concluir a venda</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#5b3a29]" checked={v.showOperator} onChange={(e) => set("showOperator", e.target.checked)} />Mostrar o nome do atendente no recibo</label>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <a className="btn-ghost" href="/recibo/teste?tipo=recibo" target="_blank" rel="noreferrer">Ver recibo de teste</a>
        <a className="btn-ghost" href="/recibo/teste?tipo=pedido" target="_blank" rel="noreferrer">Ver pedido de teste</a>
        <button className="btn-primary" disabled={pending}>{pending ? "Salvando..." : "Salvar"}</button>
      </div>
    </form>
  );
}
