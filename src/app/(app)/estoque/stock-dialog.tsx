"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal, toast } from "@/components/ui";
import { stockAdjustAction, stockEntryAction } from "./actions";

export function StockDialog({ productId, name, current, unit }: { productId: string; name: string; current: number; unit: string }) {
  const [mode, setMode] = useState<"entry" | "adjust" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = String(f.get("value") ?? "");
    const notes = String(f.get("notes") ?? "");
    setError("");
    start(async () => {
      const r = mode === "entry" ? await stockEntryAction(productId, value, notes) : await stockAdjustAction(productId, value, notes);
      if (!r.ok) return setError(r.error);
      toast(mode === "entry" ? "Entrada registrada." : "Estoque ajustado.");
      setMode(null);
      router.refresh();
    });
  }

  return (
    <>
      <div className="flex justify-end gap-2">
        <button className="btn-primary px-3 py-1.5" onClick={() => setMode("entry")}>Entrada</button>
        <button className="btn-ghost px-3 py-1.5" onClick={() => setMode("adjust")}>Ajustar</button>
      </div>
      <Modal open={mode !== null} onClose={() => setMode(null)} title={mode === "entry" ? `Entrada: ${name}` : `Ajuste: ${name}`}>
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-stone-500">Saldo atual: <b className="text-ink">{current} {unit}</b></p>
          <div>
            <label className="label">{mode === "entry" ? "Quantidade a adicionar" : "Saldo correto após a contagem"}</label>
            <input name="value" inputMode="decimal" className="input" autoFocus required />
          </div>
          <div>
            <label className="label">{mode === "entry" ? "Observação (opcional)" : "Motivo do ajuste"}</label>
            <input name="notes" className="input" required={mode === "adjust"} />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setMode(null)}>Cancelar</button>
            <button className="btn-primary" disabled={pending}>{mode === "entry" ? "Registrar entrada" : "Confirmar ajuste"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
